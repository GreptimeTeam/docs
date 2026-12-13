---
keywords: [batching mode, flow management, Flownode components, Flownode limitations, continuous aggregation]
description: Overview of Flownode's batching mode, the active execution mode for continuous data aggregation, including its architecture and query execution flow.
---

# Batching Mode

This guide provides a brief overview of the batching mode in `flownode`. It's intended for developers who want to understand the internal workings of this mode.

## Overview

Flownode periodically executes a user-defined query. When a time window can be identified, it can limit the work to windows affected by writes.

The core idea is to:
1.  Define a `flow` with a SQL query that aggregates data from a source table into a sink table.
2.  The query typically includes a time window function (e.g., `date_bin`) on a timestamp column.
3.  When new data is inserted into the source table, the system marks the corresponding time windows as "dirty."
4.  A background task runs on its own cadence, consumes the pending dirty windows at its next evaluation, and re-runs the aggregation query for those time ranges.
5.  The results are then inserted into the sink table, effectively updating the aggregated view.

## Architecture

The batching mode consists of several key components that work together to achieve this continuous aggregation. As shown in the diagram below:

```mermaid
flowchart TB
    FE_W["Frontend (write path)"] -->|"DirtyWindowRequests<br/>(timestamps / time ranges)"| ENG["BatchingEngine"]
    ENG -->|"mark affected windows"| DTW("DirtyTimeWindows<br/>pending ranges per task")
    DTW -->|"read at next evaluation"| RUN["BatchingTask<br/>schedule or polling cadence"]
    RUN -.->|"clear processed"| DTW
    RUN -->|"windowed: INSERT INTO sink SELECT<br/>with time predicates"| FE_Q["Frontend (query path)"]
    RUN -->|"TQL or unprunable plan:<br/>unfiltered full query"| FE_Q
    FE_Q -->|"scan"| SRC["Source table"]
    FE_Q -->|"upsert by time window"| SINK["Sink table"]
```

### `BatchingEngine`

The `BatchingEngine` is the heart of the batching mode. It's a central component that manages all active flows. Its primary responsibilities are:

-   **Task Management**: It maintains a map of `FlowId` to `BatchingTask`. It handles the creation, deletion, and retrieval of these tasks.
-   **Event Dispatching**: When Frontend sends `DirtyWindowRequests` containing source timestamps or time ranges (handled via `handle_mark_dirty_time_window`), the `BatchingEngine` identifies which flows are affected and marks the corresponding windows dirty in each `BatchingTask`. Notifications are best-effort: Frontend drops requests that exceed its pending timestamp limit and only logs RPC failures.

### `BatchingTask`

A `BatchingTask` represents a single, independent data flow. Each task is associated with one `flow` definition and runs in its own asynchronous loop.

-   **Configuration (`TaskConfig`)**: This struct holds the immutable configuration for a flow, such as the SQL query, source and sink table names, and time window expression.
-   **State (`TaskState`)**: This contains the dynamic, mutable state of the task, most importantly the `DirtyTimeWindows`.
-   **Execution Loop**: The task runs an infinite loop (`start_executing_loop`) that:
    1.  Checks for a shutdown signal.
    2.  Sleeps until its next evaluation time. A task with an evaluation schedule sleeps until the next scheduled time; an adaptive task sleeps for a polling interval derived from the time window size and the minimum refresh duration.
    3.  Generates a new query plan (`gen_insert_plan`) based on the current set of dirty time windows.
    4.  Executes the query (`execute_logical_plan`) against the database.
    5.  Cleans up the processed dirty windows.

### `TaskState` and `DirtyTimeWindows`

-   **`TaskState`**: This struct tracks the runtime state of a `BatchingTask`, including the `dirty_time_windows` that determine its pending work.
-   **`DirtyTimeWindows`**: This data structure tracks which time windows have received new data since the last query execution. It stores a set of non-overlapping time ranges. The execution loop uses it to build a `WHERE` clause that selects only the dirty windows from the source table.

### `TimeWindowExpr`

The `TimeWindowExpr` is a helper utility for dealing with time window expressions like `date_bin`.

-   **Evaluation**: It can take a timestamp and evaluate the time window expression to determine the start and end of the window that the timestamp falls into.
-   **Window Size**: It can also determine the size (duration) of the time window from the expression.

The same calculation is used to mark dirty windows and generate the source-table filters.

## Query Execution Flow

Here's a simplified step-by-step walkthrough of how a query is executed in batch mode:

1.  **Data Ingestion**: New data is written to a source table.
2.  **Marking Dirty**: After writing to the source table, `Frontend` sends a best-effort `DirtyWindowRequests` notification carrying the affected timestamps or time ranges (not row data) to `BatchingEngine`. `BatchingEngine` uses the `TimeWindowExpr` associated with each relevant flow to map those timestamps to time windows and adds them to the `DirtyTimeWindows` set in the corresponding `TaskState`. Marking a window dirty does not wake the task.
3.  **Next Evaluation**: The `BatchingTask`'s execution loop reaches its next evaluation, either at a scheduled time or after its adaptive polling interval, and consumes the pending dirty windows.
4.  **Plan Generation**: The task calls `gen_insert_plan`. This method:
    -   Inspects the `DirtyTimeWindows`.
    -   Generates a series of `OR`'d `WHERE` clauses (e.g., `(ts >= 't1' AND ts < 't2') OR (ts >= 't3' AND ts < 't4') ...`) that cover the dirty windows.
    -   Rewrites the original SQL query to include this new filter, ensuring that only the necessary data is processed.
5.  **Execution**: The modified query plan is sent to the `Frontend` for execution. The database processes the aggregation on the filtered data.
6.  **Upsert**: The results are inserted into the sink table. The sink table is typically defined with a primary key that includes the time window column, so new results for an existing window will overwrite (upsert) the old ones.
7.  **State Update**: The `DirtyTimeWindows` set is cleared of the windows that were just processed. The task then goes back to sleep until the next interval.
