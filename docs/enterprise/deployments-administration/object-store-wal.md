---
keywords: [enterprise, cluster, object store WAL, S3, region migration, region failover, preview]
description: Configure the object store WAL for a GreptimeDB Enterprise cluster, including deployment requirements, metadata operations to avoid, and known limitations of the preview.
---

# Object Store WAL for Clusters

:::warning Preview

The object store WAL in cluster mode is a preview feature of GreptimeDB Enterprise. Use it only for new clusters. After a cluster has used it, you cannot downgrade the cluster to a version that does not support it.

:::

With the object store WAL, a cluster stores its WAL in an object store such as S3. Datanodes need neither a local persistent volume for the WAL nor a Kafka cluster, and [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) and [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) can recover writes that were not flushed.

This page covers what is specific to cluster mode. For the supported object stores, durability modes, batching, request cost and corrupted data, see [Object Store WAL](/user-guide/deployments-administration/wal/object-store-wal.md).

## How it works

- Each Datanode writes and reclaims its own WAL under `<prefix>/datanodes/<node_id>/epochs/0/`. All Datanodes use the same object store location and `prefix`.
- When a region moves, the new Datanode reads the region's unflushed writes, called the WAL tail, from the previous Datanode's directory. Metasrv coordinates leases, migrations and failovers. If the previous Datanode does not hand the region over, Metasrv waits for its lease to expire before another Datanode takes over. The lease is 10 seconds at the default `heartbeat_interval`.
- A data region accepts writes as soon as the move completes and replays the tail in the background. Until the replay finishes, the region rejects reads.
- The metadata region of a metric engine table is recovered before it becomes writable, so it has no background replay.
- After the new Datanode has replayed the tail, the previous Datanode deletes the WAL data in the background. It checks every 60 seconds.

## Configuration

Set the same `provider` and `prefix` on Metasrv and on every Datanode before you create any table.

Metasrv:

```toml
# Optional. Moves regions away from failed Datanodes. The default is false.
enable_region_failover = true

[wal]
provider = "experimental_object_store"
prefix = "wal"
```

Every Datanode:

```toml
[wal]
provider = "experimental_object_store"
prefix = "wal"
# An empty name selects the default object store in [storage].
storage_provider = ""
ack_mode = "durable"

[storage]
type = "S3"
bucket = "<bucket>"
root = "<root>"
# Add the region, endpoint and credentials of your object store.
```

:::warning

- **The same `prefix` everywhere**: Metasrv and all Datanodes must use the same `prefix`. Do not set a different `prefix` for each node; GreptimeDB adds the node ID itself.
- **The same object store location on all Datanodes**: the storage that `storage_provider` selects must have the same bucket and root on every Datanode.

With a mismatch, regions fail to open, or migrations, failovers and tail replays keep failing.

:::

Metasrv reads only `prefix` and does not access the WAL files, so it can also use the same `[wal]` section as the Datanodes. The defaults are `prefix = "wal"`, `storage_provider = ""` and `ack_mode = "durable"`. For the other Datanode options, see [Options](/user-guide/deployments-administration/wal/object-store-wal.md#options).

Region Failover does not need `allow_region_failover_on_local_wal` with this WAL.

## Deployment requirements

Not meeting these requirements can lose acknowledged writes or make regions unavailable.

### Object store

- **Supported store**: the object store must support conditional create, strongly consistent listing and read-after-write consistency. Use one of the [supported object stores](/user-guide/deployments-administration/wal/object-store-wal.md#supported-object-stores), and a bucket without versioning. Do not use the S3-compatible endpoint of Google Cloud Storage, or HDFS. Each Datanode checks conditional create on the WAL storage at startup, but nothing checks consistency.
- **Table data storage**: if the WAL and the table data are in different storages, the table data storage must meet the same requirements. GreptimeDB does not check it at startup.
- **Permissions**: every Datanode needs read, write, list and delete access to the whole `<prefix>/`, including the directories of other Datanodes.
- **One location per cluster**: do not let two clusters, or a cluster and a standalone instance, use the same location and `prefix`.

### Cluster and Datanodes

- **New clusters only**: choose this WAL when you create the cluster.
- **One process per node ID**: start a new process with the same node ID only after the old process has exited. A Kubernetes StatefulSet ensures this unless you force-delete a Pod. A rolling update of a Deployment does not. If a node is unreachable, make sure it is powered off or isolated first. Overlapping processes can lose acknowledged writes, stop the WAL of the new process, or prevent the Datanode from starting. If `greptime_logstore_object_store_wal_poisoned_total` increases, confirm that the old process has exited before you restart the Datanode.
- **Graceful shutdown**: give Datanodes enough time to store the WAL data still in memory. If the object store is not responding, a shutdown can take about 2 minutes, so on Kubernetes set `terminationGracePeriodSeconds` above that. A process killed earlier is treated as crashed.
- **No suspended Datanodes**: do not suspend or freeze a Datanode, or clone it from a memory snapshot. Leases rely on the monotonic clock of the machine, and a resumed Datanode could acknowledge writes after its lease expired.
- **Removing a node's WAL**: delete the directory of a Datanode only after the node is permanently gone, all its regions have been moved, and no region still has to replay a tail from it.

### Metasrv and metadata

- **Clocks**: the Metasrv wall clock must not jump forward, or a failover can start before the old lease expires. Keep the wall clocks of Metasrv and Datanodes within 5 minutes of each other. Metasrv refuses a Datanode whose clock was further ahead when it started.
- **One active Metasrv**: only one Metasrv may issue leases at a time, and all Metasrv instances must use the same `heartbeat_interval`.
- **Metadata store**: reads and writes of the metadata store must be linearizable.
- **Restoring a metadata snapshot**: stop all Datanodes before you run `greptime cli meta snapshot restore`. If any region leader in the snapshot differs from the current one, stop writes and flush the tables before you stop the Datanodes. Do not edit the Datanode epochs that Metasrv records while the Datanodes are running.
- **No manual route changes**: move regions only with [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md). See the next section.

## Do not change routes manually

Changing a table route directly skips the WAL handover. The unflushed WAL tail can be lost without any error.

`greptime cli migrate-region-route` rejects tables that use the object store WAL, also with `--dry-run`. It writes no snapshot and fails with an `Unsupported` error that contains the following text:

```text
table <table> uses the object-store WAL; use region migration instead
```

The [`greptime cli meta`](/reference/command-lines/utilities/metadata-interaction.md) commands have no such check, in either the open-source or the Enterprise binary. **Do not use the following commands on tables that use the object store WAL:**

| Command | Risk |
| --- | --- |
| `greptime cli meta put table route` | Replaces the table route without a WAL handover. |
| `greptime cli meta put key --no-validate` | Can overwrite table routes and Datanode table metadata without any validation. |
| `greptime cli meta del key`, `greptime cli meta del table` | Remove table metadata. Datanodes can then treat the table as dropped and delete its WAL. |
| `greptime cli meta snapshot restore` while Datanodes are running | Replaces routes and Datanode epochs that are in use. |

## Known limitations

### WAL provider and versions

- **No switching**: an existing cluster or table cannot switch between this WAL and `raft_engine` or `kafka`, even after a flush.
- **No downgrade**: versions that do not support this WAL in cluster mode refuse to start with it, and the tables cannot be opened with another WAL provider.

### Durability

- **`enqueued` mode can lose writes**: if a Datanode crashes or loses its connection to Metasrv, acknowledged writes that are not in the object store yet are lost. The same can happen when a migration has to take a region over because the previous Datanode did not hand it over, and that Datanode's uploads are stalled. Use the default `durable` mode if you cannot lose acknowledged writes.
- **`skip_wal` rows**: rows written with `skip_wal` are durable only after a flush. A planned migration flushes them first, and rolls back if it cannot. They can be lost when a Datanode crashes, loses its connection to Metasrv, or reloads a region.

### While a WAL tail is being replayed

- **Reads are rejected**: queries fail with the retryable error `Region <region_id> still has WAL tails to recover`. This is usually short after a planned migration, and can last from seconds to minutes after a failover. A query fails if any region it reads is affected, including queries on [Read Replicas](/enterprise/read-replicas/overview.md). If a physical region of the metric engine is affected, queries on all metrics in that physical table fail. Clients should retry.
- **Some operations are rejected**: `TRUNCATE`, `ADMIN discard_unflushed`, most `ALTER TABLE` operations, [soft-drop](/enterprise/soft-drop.md) and repartition fail with a retryable error. Changing table options and adding nullable columns without a default value still work.
- **Compaction and GC pause**: the region is not compacted, so its number of SST files grows, and GC does not clean up its orphan files.
- **A replay that keeps failing**: reads stay rejected, and the WAL of the previous Datanode cannot be fully reclaimed. `greptime_mito_tail_replay_failure_total` increases, and the Datanode logs `Failed to replay the pending WAL tails of region`. GreptimeDB keeps retrying, so fix the cause first, such as missing permissions. As a last resort, `ADMIN discard_pending_tails(<table_name_or_region_id>, <node_id>)` gives up the tails written by Datanode `<node_id>`. **The unflushed writes in these tails are permanently lost.**

### Availability

- **Request rate limits**: during the failover of a Datanode with many regions, several Datanodes read the same WAL directory. Amazon S3 supports about 5,500 GET requests per second per prefix, so throttling can slow down the replay and extend the time that reads are rejected.
- **Temporary write rejection**: when the object store throttles requests, a region can conflict with its own earlier metadata update and reload. It rejects writes for seconds to tens of seconds and then recovers by itself. If this happens often, check the object store for throttling.

### Preview limitations

- **Migration rollback**: if a migration times out and rolls back while the target Datanode is still completing the handover, the target can still commit a change to the region's manifest. The source Datanode then has to reload the region. Writes recorded in the WAL are kept, but `skip_wal` rows written to the source after the rollback can be lost.
- **Repartition**: do not repartition tables that use this WAL in production, either manually or with [Auto Repartition](/enterprise/autopilot/auto-repartition.md). If a repartition fails and rolls back, or if the table receives writes during the repartition, acknowledged writes can be lost or replaced by older values.
