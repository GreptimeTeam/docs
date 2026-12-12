---
keywords: [Flownode, batching mode, streaming mode, dataflow, dirty time windows]
description: How Flownode schedules queries over persisted source data and tracks dirty windows.
---

# Dataflow

Flownode evaluates queries over persisted source data and writes results to a sink table. From v1.4.0-beta.1, it rejects sources with `ttl = 'instant'`. TQL and SQL without a usable time window require an explicit `EVAL INTERVAL`. See [Manage Flows](/user-guide/flow-computation/manage-flow.md).

## Batching mode

Batching mode reuses GreptimeDB's query engine instead of maintaining an operator graph for every incoming row. For a time-windowed Flow, its main loop is:

1. A source-table write marks the affected time windows as dirty.
2. A `BatchingTask` runs on its evaluation schedule or adaptive polling cadence and collects the pending dirty windows at that evaluation. Marking a window dirty does not wake the task.
3. The task adds time predicates for those windows to the Flow query and asks Frontend to execute it against the source tables.
4. The query result is inserted into the sink table, updating the materialized result for windows that were evaluated.
5. Successfully processed windows are removed from the dirty set. Failed work remains available for a later evaluation.

TQL flows and scheduled SQL flows whose plans cannot be pruned safely by dirty windows run the complete query. The dirty set only signals that work is pending. See [Batching Mode](./batching_mode.md) for details.

## Streaming mode

The streaming executor was removed in v1.4.0-beta.1. For older deployments, see [Migrate streaming flows](/user-guide/deployments-administration/upgrade.md#migrate-streaming-flows).
