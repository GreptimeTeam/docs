---
keywords: [architecture, compute-storage separation, Metasrv, Frontend, Datanode, Flownode, object storage, WAL]
description: Overview of GreptimeDB standalone and distributed architecture, component responsibilities, and write, query, and Flow paths.
---

# Architecture

GreptimeDB runs as one standalone process or as a distributed cluster. Both use the same SQL, PromQL, and ingestion protocols, and both can keep data files in object storage, so storage grows independently of compute.

| Deployment | When to use it |
| --- | --- |
| Standalone | One node handles the workload: development, edge devices, and small to medium-sized production systems |
| [Active-active failover](/enterprise/deployments-administration/disaster-recovery/overview.md) (Enterprise) | Two nodes back each other up, for small and medium-sized or edge deployments that don't need a distributed cluster |
| Distributed cluster | The workload needs more than one node, or compute has to scale out and recover automatically when a node fails |

For why real-time monitoring and historical analysis can share this storage and query foundation, see [Why GreptimeDB](./why-greptimedb.md#one-system-for-real-time-monitoring-and-historical-analysis).

## High-level Architecture

![Clients connect to the Frontend, which uses metadata from Metasrv to send reads and writes to Datanodes. Datanodes record writes in the WAL and store data files in object storage.](/greptimedb-distributed-architecture.svg)

## How data is distributed

A table has one or more Regions, and each Region holds part of the table's rows. [Partition rules](/user-guide/deployments-administration/manage-data/table-sharding.md) decide which Region a row belongs to. In a cluster, the Regions of a table are placed on different Datanodes, which share the writes and queries.

![Example: a partitioned table has six Regions on three Datanodes. After a Datanode is added, Region 6 is migrated to it, and the data files stay in shared object storage.](/cluster-scaling.svg)

With shared object storage, [moving a Region](/user-guide/deployments-administration/manage-data/region-migration.md) to another Datanode doesn't copy its data files. A cluster uses this in two ways:

- **Scale out**: add Datanodes and migrate Regions to them. If a table has too few Regions, [split its partitions](/user-guide/deployments-administration/manage-data/repartition.md) first.
- **Recover from a failure**: with Remote WAL, [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) can reopen the Regions of a failed Datanode on other Datanodes automatically.

For the steps to scale a production cluster and the effect of each component failure, see [Production Deployment](/user-guide/deployments-administration/production-deployment.md).

## Components

A cluster has three core components and an optional one for Flow:

- **Frontend**: Accepts [client protocols](/user-guide/protocols/overview.md), authenticates requests, plans distributed queries, and routes reads and writes. It is stateless, so you can add or remove Frontends at any time.
- **Datanode**: Hosts Regions, executes reads and writes, records the [WAL](/user-guide/deployments-administration/wal/overview.md), and stores data files in the configured [storage location](./storage-location.md).
- **Metasrv**: Manages [metadata](/user-guide/deployments-administration/manage-metadata/overview.md), such as table definitions and Region locations, and schedules Regions across Datanodes.
- **Flownode (optional)**: Runs [Flow](/user-guide/flow-computation/overview.md) tasks that continuously compute and materialize derived data in sink tables.

In standalone mode, one GreptimeDB process provides these database functions without separate service deployment.

## How It Works

The following paths describe distributed mode. Standalone mode runs the same database functions in one process.

### Write Path

1. A client sends data through a supported ingestion protocol.
2. Frontend resolves table and Region routes from Metasrv metadata.
3. Frontend splits the request and forwards rows to the Datanodes that host the target Regions.
4. A Datanode writes to memory and the configured [WAL](/user-guide/deployments-administration/wal/overview.md), then eventually flushes immutable data files to the table's configured [storage provider](./storage-location.md).

### Query Path

1. A client submits SQL, PromQL, or an explicitly supported query API such as the Jaeger-compatible API.
2. Frontend plans the query and dispatches work to Datanodes that host the relevant Regions.
3. Datanodes read in-memory data and persistent files, use local caches when applicable, apply pruning and indexes, and return partial results.
4. Frontend combines the results and returns the response.

### Flow Path (Optional)

When Flow is enabled, Frontend mediates its data path. Flownode queries source tables and writes materialized results to sink tables through Frontend. Source and sink tables keep their own schema, TTL, indexes, and storage settings. See [Flow Computation](/user-guide/flow-computation/overview.md).

For storage responsibilities, see [Storage Location](./storage-location.md). For implementation details, see the [Contributor Guide](/contributor-guide/overview.md).
