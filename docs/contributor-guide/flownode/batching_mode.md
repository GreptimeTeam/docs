---
keywords: [batching mode, Flownode, dirty time windows, EVAL INTERVAL, continuous aggregation]
description: How Flownode tracks time windows with new data, schedules evaluations, and writes the results to the sink table.
---

# Batching Mode

<AnchorAlias id="overview" />
<AnchorAlias id="batching-mode" />

In batching mode, Flownode evaluates each Flow as an ordinary query over persisted source data and writes the result to the sink table. When the query groups by a time window, for example with `date_bin`, the query is limited to the windows that received new data. Nearby windows can be merged into one time range.

Source tables must persist their data, so a table with `ttl = 'instant'` cannot be a source. TQL and SQL without a usable time window require an explicit `EVAL INTERVAL`. See [Manage Flows](/user-guide/flow-computation/manage-flow.md) for the syntax.

## Architecture

```mermaid
sequenceDiagram
    participant C as Client
    participant FE as Frontend
    participant DN as Datanode
    participant FN as Flownode
    C->>FE: INSERT into source table
    FE->>DN: write rows to source regions
    FE-)FN: DirtyWindowRequests (table_id, timestamps / time ranges, no rows)
    Note over FN: BatchingEngine maps timestamps to windows<br/>with TimeWindowExpr and adds them to DirtyTimeWindows
    loop each evaluation (EVAL INTERVAL or adaptive polling)
        Note over FN: take windows out of DirtyTimeWindows
        FN->>FE: INSERT INTO sink SELECT ... WHERE <dirty windows>
        FE->>DN: scan source regions
        FE->>DN: write results to sink regions
        FE-->>FN: done
        Note over FN: if the query failed, put the windows back
    end
```

<AnchorAlias id="batchingengine" />
<AnchorAlias id="batchingtask" />
<AnchorAlias id="taskstate-and-dirtytimewindows" />
<AnchorAlias id="timewindowexpr" />

| Type | Responsibility |
| --- | --- |
| [`BatchingEngine`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/engine.rs) | Owns the tasks of all Flows and maps dirty-window notifications to the affected tasks. |
| [`BatchingTask`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/task.rs) | Runs the loop of one Flow. `TaskConfig` holds its immutable definition and `TaskState` its runtime state. |
| [`DirtyTimeWindows`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/state.rs) | The set of time ranges that wait to be recomputed. |
| [`TimeWindowExpr`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/time_window.rs) | Evaluates a window expression such as `date_bin`, to map a timestamp to its window. |
| [`EvalSchedule`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/eval_schedule.rs) | Computes the evaluation times of a Flow that has `EVAL INTERVAL`. |

## Query Execution Flow

1. After Frontend writes rows to the source Regions, it sends `DirtyWindowRequests` to Flownode. The requests carry table IDs with timestamps or time ranges, not rows.
2. `BatchingEngine` maps the timestamps to windows and adds them to the dirty set of each affected task. This does not wake the task.
3. The task runs at its next evaluation: a scheduled time if the Flow has `EVAL INTERVAL`, or else after a polling interval derived from the window size and the minimum refresh duration.
4. The task takes windows out of the dirty set and adds them to the query as time predicates, such as `(ts >= 't1' AND ts < 't2') OR (ts >= 't3' AND ts < 't4')`, and sends it to Frontend as an `INSERT INTO ... SELECT`.
5. New results replace the old ones in the sink table, whose key includes the time window.
6. If the query fails, the task puts the windows back for a later evaluation.

Windows must leave the dirty set before the query runs, not after it succeeds. A write that arrives during the query then marks its window dirty again, and the next evaluation covers it.

TQL flows, and scheduled SQL flows whose plans cannot be pruned safely by dirty windows, run the complete query. For them, the dirty set only signals that work is pending.

Dirty-window notifications are best-effort. Frontend drops notifications that exceed its limit on pending timestamps, and only logs RPC failures. If a notification is lost, the result can stay stale until a later evaluation covers that window.
