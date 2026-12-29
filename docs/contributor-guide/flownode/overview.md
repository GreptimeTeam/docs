---
keywords: [Flownode, continuous aggregation, Flow, batching mode]
description: The role of Flownode in a GreptimeDB cluster, its components, and where to find the code.
---

# Flownode

<AnchorAlias id="introduction" />

Flownode runs [continuous aggregation](/user-guide/flow-computation/overview.md). Each Flow is a query over one or more source tables whose results are written to a sink table. Flownode stores no table data: it asks Frontend to run the queries and the writes.

In standalone mode, Flownode runs in the same process as the other components. In a cluster, it is a separate process that communicates over gRPC.

All Flows run in [batching mode](./batching_mode.md): Flownode periodically queries the source tables and writes the results to the sink table.

## Components

- `FlownodeEngine` receives Flow requests, such as create, drop, and flush, and passes them to the batching engine.
- `BatchingEngine` manages the running Flows and records which time windows have received new data.
- `BatchingTask` runs the query of one Flow in its own loop.
- The heartbeat task reports the node and its Flows to Metasrv.

The code is in [`src/flow`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/flow). Flow metadata and the create and drop procedures are in [`src/common/meta`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/common/meta).
