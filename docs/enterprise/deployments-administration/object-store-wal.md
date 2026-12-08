---
keywords: [enterprise, cluster, object store WAL, S3, region migration, region failover, preview]
description: Configure the object store WAL for a GreptimeDB Enterprise cluster, including deployment requirements, metadata operations to avoid, and known limitations of the preview.
---

# Object Store WAL for Clusters

:::warning Preview

The object store WAL in cluster mode is a preview feature of GreptimeDB Enterprise. It requires a GreptimeDB Enterprise version based on GreptimeDB (open source engine) v1.4 or later; the 26.05 series does not include it. Use it only for new clusters. After a cluster has used it, you cannot downgrade the cluster to a version that does not support it.

:::

With the object store WAL, a cluster stores its WAL in an object store such as S3. Datanodes need neither a local persistent volume for the WAL nor a Kafka cluster, and [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) and [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) can recover writes that were not flushed.

This page covers what is specific to cluster mode. For the supported object stores, durability modes, batching, request cost and corrupted data, see [Object Store WAL](/user-guide/deployments-administration/wal/object-store-wal.md).

## How it works

- Each Datanode writes and reclaims its own WAL under `<prefix>/datanodes/<node_id>/epochs/0/`. All Datanodes use the same object store location and `prefix`.
- When a region moves, the new Datanode reads the region's unflushed writes, called the WAL tail, from the previous Datanode's directory. Metasrv coordinates leases, migrations and failovers. If the previous Datanode does not hand the region over, Metasrv waits for its lease to expire before another Datanode takes over. The lease is 10 seconds at the default `heartbeat_interval`.
- A data region accepts writes as soon as the move completes and replays the tail in the background. Until the replay finishes, the region rejects reads.
- The metadata region of a metric engine table is recovered before it becomes writable, so it has no background replay. If the previous Datanode's WAL cannot be read, the region cannot move: a planned migration rolls back, and after a Datanode failure that region of the physical table stays unavailable until the WAL can be read. `ADMIN discard_pending_tails` does not help in this case.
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
- **Do not change `prefix` later**: each table keeps the `prefix` it was created with. If you change it after creating tables, even on all nodes together, their regions fail to open with `Object store WAL prefix mismatch`.
- **The same object store locations on all Datanodes**: the storage that `storage_provider` selects must have the same bucket and root on every Datanode. So must the storage of the table data, even if the WAL uses a different one.

With a mismatch, regions fail to open, or migrations, failovers and tail replays keep failing.

:::

Metasrv uses `provider` to select the WAL and records `prefix` for new tables. It ignores the other options of this WAL and does not access the WAL files, so it can also use the same `[wal]` section as the Datanodes. The defaults are `prefix = "wal"`, `storage_provider = ""` and `ack_mode = "durable"`. For the other Datanode options, see [Options](/user-guide/deployments-administration/wal/object-store-wal.md#options).

Region Failover does not need `allow_region_failover_on_local_wal` with this WAL.

## Deployment requirements

Not meeting these requirements can lose acknowledged writes or make regions unavailable.

### Object store

- **Supported store**: the object store must support conditional create, strongly consistent listing and read-after-write consistency. Use one of the [supported object stores](/user-guide/deployments-administration/wal/object-store-wal.md#supported-object-stores), and a bucket without versioning. Do not use the S3-compatible endpoint of Google Cloud Storage, or HDFS. Each Datanode checks conditional create on the WAL storage at startup, but nothing checks consistency.
- **Table data storage**: if the WAL and the table data are in different storages, the table data storage must meet the same requirements. GreptimeDB does not check it at startup.
- **Permissions**: each Datanode needs read, write, list and delete on its own directory `<prefix>/datanodes/<node_id>/`, and read and list on the directories of all other Datanodes. The storage check at startup also needs read, write, list and delete on `.greptime_probe/` under the storage root, unless you set `probe_on_startup = false` in `[storage]`. If all Datanodes share one set of credentials, for example Pods of one StatefulSet that use the same service account, they all need read, write, list and delete on the whole `<prefix>/`. **In that setup, a faulty or misconfigured Datanode can delete the WAL of another Datanode, including unflushed writes that exist nowhere else.**
- **One location per cluster**: do not let two clusters, or a cluster and a standalone instance, use the same bucket and root for table data. `prefix` separates only the WAL, so a different `prefix` is enough only in a storage that holds no table data.

### Cluster and Datanodes

- **New clusters only**: choose this WAL when you create the cluster.
- **One process per node ID**: start a new process with the same node ID only after the old process has exited. A Kubernetes StatefulSet ensures this unless you force-delete a Pod. A rolling update of a Deployment does not. If a node is unreachable, first confirm that the process has exited or that the machine is powered off. A network partition is not enough, because the old process may still be running and able to reach the object store. Overlapping processes can lose acknowledged writes, stop the WAL of the new process, or prevent the Datanode from starting. If `greptime_logstore_object_store_wal_poisoned_total` increases, confirm that the old process has exited before you restart the Datanode.
- **Graceful shutdown**: give Datanodes enough time to store the WAL data still in memory. If the object store is not responding, a shutdown can take about 2 minutes, so on Kubernetes set `terminationGracePeriodSeconds` above that. A process killed earlier is treated as crashed.
- **No suspended Datanodes**: do not suspend or freeze a Datanode, or clone it from a memory snapshot. Leases rely on the monotonic clock of the machine, and a resumed Datanode could acknowledge writes after its lease expired.
- **Keep the WAL of removed Datanodes**: do not delete the directory of a Datanode, even after you have removed the node. Other regions may still have to replay a tail from it, and GreptimeDB does not show whether any do. Completed migrations, a node without regions, or a failure counter that does not increase are no proof. Also exclude the whole `<prefix>/` from lifecycle rules and other automatic deletion in the object store. **Deleting the directory too early permanently loses acknowledged writes that were not flushed.** GreptimeDB does not delete the directory of a Datanode that never comes back, so it keeps using storage space.
- **Do not reuse a node ID whose directory was deleted**: regions that still need the deleted WAL can fail to open, stop the WAL of the new Datanode, or lose unflushed writes without any error. Reusing a node ID is safe if its directory is still complete and the old process has exited.

### Metasrv and metadata

- **Clocks**: the Metasrv wall clock must not jump forward, or a failover can start before the old lease expires. Keep the wall clocks of Metasrv and Datanodes within 5 minutes of each other. Metasrv refuses a Datanode whose clock was further ahead when it started.
- **One active Metasrv**: only one Metasrv may issue leases at a time, and all Metasrv instances must use the same `heartbeat_interval`.
- **Metadata store**: reads and writes of the metadata store must be linearizable.
- **Metadata snapshots**: follow [Restore a metadata snapshot](#restore-a-metadata-snapshot). Do not edit the Datanode epochs that Metasrv records while the Datanodes are running.
- **No manual route changes**: move regions only with [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md). See the next section.

## Do not change routes manually

Changing a table route directly skips the WAL handover. The unflushed WAL tail can be lost without any error, and the region can fail to open on the new Datanode. If that Datanode started with an empty WAL directory, its WAL can also stop, and it then rejects writes to all its regions that use the WAL.

The Enterprise command `greptime cli migrate-region-route` rewrites the region routes in a metadata snapshot file. It stops at the first table that uses the object store WAL, also with `--dry-run`. It then writes no output snapshot, not even for the other tables, and fails with an `Unsupported` error that contains the following text:

```text
table <table> uses the object-store WAL; use region migration instead
```

The [`greptime cli meta`](/reference/command-lines/utilities/metadata-interaction.md) commands have no such check, in either the open-source or the Enterprise binary. **Do not use the following commands on tables that use the object store WAL:**

| Command | Risk |
| --- | --- |
| `greptime cli meta put table route` | Replaces the table route without a WAL handover. |
| `greptime cli meta put key --no-validate` | Can overwrite table routes and Datanode table metadata without any validation. |
| `greptime cli meta del key`, `greptime cli meta del table` | Remove table metadata. Datanodes can then treat the table as dropped and delete its WAL. |
| `greptime cli meta snapshot restore` while Datanodes are running, especially with `--force` | Replaces routes and Datanode epochs that are in use. `--force` overwrites them in a metadata store that is not empty. |

## Restore a metadata snapshot

**Restore only a snapshot in which every region has the same leader as now.** With a different leader, a region can fail to open with an error that contains `does not hold the history of region`, even after a flush, and writes that were not flushed can be lost. If you cannot complete one of steps 1 to 3, do not restore. Contact Greptime support, and do not set `accept_missing_history` as the error suggests.

1. Enable [Cluster Maintenance Mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md) and [pause the Procedure Manager](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md), so that no region moves. Then wait until this query returns no rows:

   ```sql
   SELECT * FROM information_schema.procedure_info WHERE status NOT IN ('Done', 'Failed');
   ```

2. Stop writes and flush all tables, including the physical tables of the metric engine. Record the [next table ID](/user-guide/deployments-administration/maintenance/sequence-management.md#get-next-table-id).
3. [Save the current metadata](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#export-operations) to a new snapshot file with its own `--file-path`. If Metasrv sets `store_key_prefix`, pass the same `--store-key-prefix` here and in step 5. Print the table routes of both the new snapshot and the one to restore:

   ```bash
   greptime cli meta snapshot info --file-path <snapshot_file> --inspect-key '__table_route/*'
   ```

   In the routes of type `physical`, both must contain the same `region.id` values, each with the same `leader_peer.id`. An empty list, or a list without all regions of the cluster, is a failed check.

   Run the command again with `--inspect-key '__table_info/*'`. The output must be identical for both snapshots. Otherwise, tables were created, altered or dropped after the snapshot was taken.

   The snapshot to restore must also contain no unfinished procedures, because Metasrv runs them again when it starts, even if the Procedure Manager is paused. This command must print no keys for it:

   ```bash
   greptime cli meta snapshot info --file-path <snapshot_file> --inspect-key '/__procedure__/*'
   ```

4. Stop the whole cluster, including all Datanodes and Metasrv.
5. [Restore the snapshot](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#import-operations) into an empty metadata store without `--force`. Pass the file that you checked in step 3 with `--file-path`. Check the command output: with a non-empty store, the command restores nothing but still exits successfully.
6. Start Metasrv. Enable maintenance mode and pause the Procedure Manager again, because the restore also replaces these settings. If the next table ID is now lower than the recorded one, [set it to the recorded value](/user-guide/deployments-administration/maintenance/sequence-management.md#set-next-table-id), but keep the Procedure Manager paused. Otherwise, new tables can reuse the IDs of dropped tables. Make sure that recovery mode is disabled. Then start the Datanodes and the other components. After all components are healthy, disable maintenance mode, resume the Procedure Manager and then resume writes.

## Known limitations

### WAL provider and versions

- **No switching**: an existing cluster or table cannot switch between this WAL and `raft_engine` or `kafka`, even after a flush.
- **No Noop WAL**: do not switch Datanodes to [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md), even while the object store is unavailable. GreptimeDB does not reject this, but the regions then open without replaying the WAL, and **acknowledged writes that were not flushed can be lost**. Restore access to the object store instead.
- **No downgrade**: versions that do not support this WAL in cluster mode refuse to start with it, and the tables cannot be opened with `raft_engine` or `kafka`.

### Durability

- **`enqueued` mode can lose writes**: acknowledged writes that are not in the object store yet are lost if the Datanode crashes, if it stops while it cannot upload them, or if another Datanode takes the region over before they are uploaded. A Datanode that loses its connection to Metasrv stops uploading when its lease expires and continues when the lease is renewed, so a short interruption alone does not lose them. Use the default `durable` mode if you cannot lose acknowledged writes.
- **`skip_wal` rows**: rows written with `skip_wal` are durable only after a flush. A planned migration flushes them first, and rolls back if it cannot. They can be lost when a Datanode crashes or reloads a region, or when another Datanode takes the region over after a failure.

### While a WAL tail is being replayed

- **Reads are rejected**: queries fail with the retryable error `Region <region_id> still has WAL tails to recover`. This is usually short after a planned migration, and can last from seconds to minutes after a failover. A query fails if any region it reads is affected, including queries on [Read Replicas](/enterprise/read-replicas/overview.md). Many metrics can share one physical region of the metric engine; if it is affected, queries on any of them fail if they read that region. Clients should retry. A migration in state `Done` accepts writes but may still reject reads. To check, run a query that reads the region; `information_schema` does not show the replay.
- **Some operations are rejected**: `TRUNCATE`, `ADMIN discard_unflushed`, most `ALTER TABLE` operations, [soft-drop](/enterprise/soft-drop.md) and repartition fail with a retryable error. Changing table options and adding nullable columns without a default value still work.
- **Compaction and GC pause**: the region is not compacted, so its number of SST files grows. `ADMIN compact_table` returns successfully without compacting it. GC also does not clean up its orphan files.
- **A replay that keeps failing**: reads stay rejected, and the WAL of the previous Datanode cannot be fully reclaimed. `greptime_mito_tail_replay_failure_total` increases, and the Datanode logs `Failed to replay the pending WAL tails of region`. GreptimeDB keeps retrying, so fix the cause, such as missing permissions. If the WAL cannot be recovered, see the next section.

### Discard a tail that cannot be replayed

:::danger

`ADMIN discard_pending_tails` permanently deletes the acknowledged writes that exist only in the discarded tails. Use it only if the WAL of the previous Datanode is missing or damaged and cannot be restored.

:::

1. In the log of the Datanode that now leads the region, find `Failed to replay the pending WAL tails of region`. The region is printed as `4398046511104(1024, 0)`; the region ID is the number before the parenthesis.
2. In the cause of that error, find the node that wrote the tail, for example `Failed to read the WAL of node 1 for region 4398046511104(1024, 0)`. Do not take the node ID from `region_peers`, which shows where the region is now. If the cause names no node, do not guess and do not discard anything. Contact Greptime support.
3. Discard the tails that this node wrote for this region:

   ```sql
   ADMIN discard_pending_tails(4398046511104, 1);
   ```

The region must be a writable leader, or the statement fails. It returns the number of discarded tails, or 0 if none match. A region can have tails from several nodes; if the replay still fails, check the log again.

With a table name, such as `ADMIN discard_pending_tails('my_table', 1)`, the statement discards the tails that node 1 wrote in **every** region of the table, including tails that could still be replayed. If it returns an error, some regions may already have discarded theirs. Logical tables of the metric engine are rejected. Discarding the tails of a physical table or region affects all logical tables that share it.

The Datanode options `accept_missing_history` and `on_corrupted_segment` do not help here. They apply when a Datanode reads its own WAL, not when it replays the tail of another Datanode. Do not set `accept_missing_history = true` to fix a failing replay: it applies to every region that the Datanode opens, and can lose their unflushed writes.

Do not confuse `discard_pending_tails` with [`ADMIN discard_unflushed`](/reference/sql/admin.md#discard-unflushed-data), which permanently deletes all unflushed data of a region whose flushes keep failing and block writes. It does not help with a failing replay, and is rejected until the replay has finished.

### Availability

- **Request rate limits**: during the failover of a Datanode with many regions, several Datanodes read the same WAL directory. Amazon S3 supports about 5,500 GET requests per second per prefix, so throttling can slow down the replay and extend the time that reads are rejected.
- **Temporary write rejection**: when the object store throttles requests, a region can conflict with its own earlier metadata update and reload. It rejects writes for seconds to tens of seconds and then recovers by itself. If this happens often, check the object store for throttling.

### Preview limitations

- **Migration rollback**: if a migration times out and rolls back while the target Datanode is still completing the handover, the target can still commit a change to the region's manifest. The source Datanode then has to reload the region. Writes recorded in the WAL are kept, but `skip_wal` rows written to the source after the rollback can be lost.
- **Repartition**: do not repartition tables that use this WAL in production, either manually or with [Auto Repartition](/enterprise/autopilot/auto-repartition.md). If a repartition fails and rolls back, or if the table receives writes during the repartition, acknowledged writes can be lost or replaced by older values.
