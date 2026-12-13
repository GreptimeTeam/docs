---
keywords: [Flownode, batching mode, dataflow, dirty time windows]
description: How Flownode schedules queries over persisted source data and tracks dirty windows.
---

# Dataflow

Flownode evaluates queries over persisted source data and writes results to a sink table. It rejects sources with `ttl = 'instant'`. TQL and SQL without a usable time window require an explicit `EVAL INTERVAL`. See [Manage Flows](/user-guide/flow-computation/manage-flow.md).

## Batching mode

Batching mode reuses GreptimeDB's query engine instead of maintaining an operator graph for every incoming row.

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
        FN->>FE: INSERT INTO sink SELECT ... WHERE <dirty windows>
        FE->>DN: scan source regions
        FE->>DN: write results to sink regions
        FE-->>FN: done
        Note over FN: clear processed windows, failed windows stay dirty
    end
```

For a time-windowed Flow, its main loop is:

1. After writing rows to the source regions, Frontend sends asynchronous `DirtyWindowRequests` (containing only table IDs and timestamps or time ranges, not row payloads) to Flownode to mark affected time windows as dirty.
2. A `BatchingTask` runs on its evaluation schedule or adaptive polling cadence and collects the pending dirty windows at that evaluation. Marking a window dirty does not wake the task.
3. The task adds time predicates for those windows to the Flow query and asks Frontend to execute it against the source tables.
4. The query result is inserted into the sink table, updating the materialized result for windows that were evaluated.
5. Successfully processed windows are removed from the dirty set. Failed work remains available for a later evaluation.

Dirty-window notifications from Frontend are best-effort: notifications that exceed the pending timestamp budget are dropped and RPC failures to Flownode are only logged. When a notification is dropped or fails, the affected window is not marked dirty and is not recomputed automatically.

TQL flows and scheduled SQL flows whose plans cannot be pruned safely by dirty windows run the complete query. The dirty set only signals that work is pending. See [Batching Mode](./batching_mode.md) for details.
