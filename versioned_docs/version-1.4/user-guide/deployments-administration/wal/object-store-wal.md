---
keywords: [Configuration, Object Store WAL, GreptimeDB standalone, GreptimeDB, S3, experimental]
description: This section describes how to use the experimental object store WAL in GreptimeDB standalone, including its requirements, configuration, durability modes, cost, troubleshooting and limitations.
---
# Object Store WAL

:::warning

The object store WAL is experimental. Open-source GreptimeDB supports it in standalone mode only. GreptimeDB Enterprise also supports it in cluster mode as a preview, see [Object Store WAL for Clusters](/enterprise/deployments-administration/object-store-wal.md). Its configuration and behavior may change in future versions.

:::

The object store WAL stores the WAL in an object store such as S3, usually the same one that holds your data files. You don't need to deploy or operate any extra component. In the default `durable` mode, a write is acknowledged only after it is stored in the object store, so acknowledged writes are as durable as the object store itself. The `enqueued` mode acknowledges writes earlier and can lose some of them in a crash, see [Durability modes](#durability-modes).

The provider is named `experimental_object_store`. This page describes standalone mode. In open-source GreptimeDB, the Metasrv does not accept this provider, and a Datanode connected to a Metasrv refuses to start with the error `Object store WAL supports standalone only in this build; metasrv-controlled deployment requires a build with distributed object-store WAL integration`. To use it in a GreptimeDB Enterprise cluster, see [Object Store WAL for Clusters](/enterprise/deployments-administration/object-store-wal.md).

## Requirements

Check the following before you enable the object store WAL:

- **A new instance**: enable it when you create a standalone instance. A table keeps the WAL provider and `prefix` it was created with, so the tables of an existing instance fail to open after the instance switches to this provider, even if they were flushed first. See [Limitations](#limitations).
- **A supported object store**: the object store that holds the WAL must support conditional create, which writes an object only if it does not exist yet, and strongly consistent listing. See [Supported object stores](#supported-object-stores). An S3-compatible store that lacks either one is not supported. The local file system storage (`type = "File"`) does not provide the guarantees described on this page. By default the WAL uses the storage configured in `[storage]`, so that storage must meet these requirements unless you set `storage_provider`.
- **Its own location**: each standalone instance needs its own WAL location. Do not let two GreptimeDB instances use the same storage provider and `prefix`.

### Supported object stores

Every WAL file is written with a conditional create; with `type = "S3"`, GreptimeDB sends the condition as `If-None-Match: *`. Some object stores accept this condition but ignore it and overwrite the existing object. On such a store, the WAL can overwrite its own files and lose acknowledged writes without any error.

GreptimeDB checks this at startup, before it reads the WAL. It creates an object with a unique name under `<prefix>/datanodes/<node_id>/epochs/<generation>/probes/` twice, and the object store must refuse the second create. Then GreptimeDB deletes the object. If the object store accepts the second create, GreptimeDB refuses to start with an `Invalid WAL object store` error that says the object store overwrote an existing object on a conditional create. The check costs two writes and one delete per start. If the delete fails, GreptimeDB logs a warning and the object stays; GreptimeDB never reads it, and you can delete it. The check finds a store that ignores the condition, but not one that enforces it only some of the time, so also check the versions below.

Credentials and bucket policies must allow access to the whole `<prefix>/`, not only `objects/`. Otherwise the first create fails and GreptimeDB refuses to start with `Failed to write WAL object, path: .../probes/<uuid>`. If the WAL has a storage provider of its own, also allow access to `.greptime_probe/` under the root of that provider. The [storage startup probe](/user-guide/deployments-administration/configuration/storage.md) uses this directory, and GreptimeDB refuses to start when the probe fails.

The following object stores are known to support conditional create:

| Object store | `type` | Notes |
| --- | --- | --- |
| Amazon S3 | `S3` | Not S3 on Outposts. |
| Cloudflare R2 | `S3` | |
| Azure Blob Storage | `Azblob` | |
| Google Cloud Storage | `Gcs` | Use `type = "Gcs"`. Its S3-compatible endpoint ignores the condition. |
| Alibaba Cloud OSS | `Oss` | A bucket without versioning, see [PutObject](https://www.alibabacloud.com/help/en/oss/developer-reference/putobject). |
| MinIO | `S3` | [RELEASE.2024-05-07T06-41-25Z](https://github.com/minio/minio/releases/tag/RELEASE.2024-05-07T06-41-25Z) ([minio/minio#19682](https://github.com/minio/minio/pull/19682)) or later. See the read-quorum caveat below. |
| Ceph RGW | `S3` | Buckets without versioning, or versioned buckets from Tentacle v20.2.1 ([ceph/ceph#63348](https://github.com/ceph/ceph/pull/63348)). |
| SeaweedFS | `S3` | 4.18 ([seaweedfs/seaweedfs#8802](https://github.com/seaweedfs/seaweedfs/pull/8802)) or later, or 4.46 ([seaweedfs/seaweedfs#11109](https://github.com/seaweedfs/seaweedfs/pull/11109)) or later with more than one filer. |
| OpenStack Swift (s3api) | `S3` | 2.36.0 ([release notes](https://docs.openstack.org/releasenotes/swift/2025.2.html)) or later. |

Known caveats by store and version:

- These ignore the condition and overwrite the object, so GreptimeDB refuses to start with `Invalid WAL object store`: Google Cloud Storage through its S3-compatible endpoint ([request preconditions](https://docs.cloud.google.com/storage/docs/request-preconditions), [ClickHouse/ClickHouse#115266](https://github.com/ClickHouse/ClickHouse/issues/115266)), NetApp StorageGRID 12.0 and earlier ([PutObject](https://docs.netapp.com/us-en/storagegrid-120/s3/put-object.html)), Garage, Scality CloudServer, MinIO before RELEASE.2024-05-07T06-41-25Z, and Ceph RGW versioned buckets before Tentacle v20.2.1.
- These reject the condition, so the first create of the check fails and GreptimeDB refuses to start with `Failed to write WAL object, path: .../probes/<uuid>`: Alibaba Cloud OSS through `type = "S3"` ([error 0017-00000245](https://www.alibabacloud.com/help/en/oss/user-guide/0017-00000245)), and OpenStack Swift s3api before 2.36.0.
- Alibaba Cloud OSS, Tencent Cloud COS and Volcengine TOS document that their own no-overwrite headers have no effect on versioned buckets. GreptimeDB sends the OSS header for `type = "Oss"`, so do not use a versioned bucket there.
- MinIO community releases can skip the condition when they cannot reach a read quorum ([minio/minio#21603](https://github.com/minio/minio/issues/21603)). The fix ([minio/minio#21653](https://github.com/minio/minio/pull/21653)) is not in any community binary release.

## Configuration

Configure the WAL in the `[wal]` section of the standalone configuration file. The following example enables the object store WAL and shows the default values of its other options:

```toml
[wal]
provider = "experimental_object_store"
storage_provider = ""
prefix = "wal"
flush_interval = "100ms"
max_batch_bytes = "8MB"
ack_mode = "durable"
max_unpersisted_bytes = "64MB"
max_unpersisted_age = "8s"
on_corrupted_segment = "skip"
accept_missing_history = false
```

For a new instance that meets the [Requirements](#requirements), setting `provider` is enough.

### Options

| Configuration Option    | Description | Default Value |
| ----------------------- | ----------- | ------------- |
| `provider`              | The provider of the WAL. Set it to `experimental_object_store` to use the object store WAL. | `"raft_engine"` |
| `storage_provider`      | The storage provider that stores the WAL. Leave it empty to use the default object store configured in `[storage]`. Otherwise, set it to the `name` of a configured storage provider, see [Storage engine provider](/user-guide/deployments-administration/configuration/storage.md#storage-engine-provider). | `""` |
| `prefix`                | The path under which the WAL is stored in the storage provider. It must be a non-empty relative path without empty or `..` components. | `"wal"` |
| `flush_interval`        | How often buffered writes are written to the object store. It must be at least `10ms`. See [Latency and request cost](#latency-and-request-cost). | `"100ms"` |
| `max_batch_bytes`       | The amount of buffered data at which it is written to the object store without waiting for `flush_interval`. | `"8MB"` |
| `ack_mode`              | When a write is acknowledged: `durable` or `enqueued`. See [Durability modes](#durability-modes). | `"durable"` |
| `max_unpersisted_bytes` | In `enqueued` mode, the amount of acknowledged data not yet in the object store at which new writes wait. | `"64MB"` |
| `max_unpersisted_age`   | In `enqueued` mode, the age of the oldest acknowledged data not yet in the object store at which new writes wait. It does not limit how old that data can get, see [Durability modes](#durability-modes). | `"8s"` |
| `on_corrupted_segment`  | What to do when part of the WAL is corrupted: `skip` or `fail`. See [Corrupted data](#corrupted-data). | `"skip"` |
| `accept_missing_history` | Whether a table opens when GreptimeDB finds that the WAL at the configured location does not hold its history, for example after the WAL location changed without its files being copied. When `true`, such a table opens without its writes that were not flushed, which are lost. Use it only when the old WAL is lost for good, see [Start with missing WAL history](#start-with-missing-wal-history). | `false` |

The options other than `provider` are used only when `provider` is `experimental_object_store`. `max_unpersisted_bytes` and `max_unpersisted_age` are used only when `ack_mode` is `enqueued`.

### Where the WAL is stored

With the default `prefix`, a standalone instance stores its WAL under the following path in the storage provider:

```text
wal/datanodes/0/epochs/0/objects/
```

The general form is `<prefix>/datanodes/<node_id>/epochs/<generation>/objects/`. GreptimeDB creates and deletes the files under this path itself. Do not modify or delete them manually. The startup check in [Supported object stores](#supported-object-stores) uses the `probes/` directory next to `objects/`, so access must cover the whole `<prefix>/`.

## Move the WAL

To move only the WAL to another location, store it in a storage provider of its own:

1. If the new location is not configured yet, add it as a storage provider in `[[storage.providers]]`, see [Storage engine provider](/user-guide/deployments-administration/configuration/storage.md#storage-engine-provider). Keep the storage providers that your tables use unchanged.
2. Stop GreptimeDB.
3. Copy every file under `<prefix>/` from the old location to the same paths in the new location.
4. Set `storage_provider` to the `name` of the new storage provider and start GreptimeDB.

Changing the bucket or root of a storage provider that tables also use, such as the default storage in `[storage]`, moves the table data as well. Such a change needs the table data to be migrated too, which this procedure does not cover.

If the location changes without the files being copied, or if the files are deleted, GreptimeDB refuses to open a table when it finds that the table's WAL history is missing: when the location holds no WAL files, or when the newest WAL data there is older than what the table has already flushed. The table fails to open with an error saying that the WAL `does not hold the history of region`, and by default GreptimeDB fails to start. The error names the region, the `prefix` and the storage. GreptimeDB does not check that a location which already holds WAL files is the right one, for example an older copy or the WAL of another instance, so check the location before you start GreptimeDB.

### Start with missing WAL history

If the old WAL is lost for good, start GreptimeDB once with `accept_missing_history = true`. The affected tables open without their writes that were not flushed, which are lost. A warning names each affected region, and `greptime_logstore_object_store_wal_missing_history_accepted_total` counts them. Set the option back to `false` after GreptimeDB has written to the WAL following that start.

## Durability modes

`ack_mode` decides when a write is acknowledged to the client.

- **`durable`** (default): a write is acknowledged only after it is stored in the object store. Acknowledged writes survive a crash. The cost is latency: a write usually waits up to one `flush_interval` plus one object store request, and longer when the object store is slow or earlier writes are still being stored.
- **`enqueued`**: a write is acknowledged as soon as GreptimeDB accepts it, and it is written to the object store in the background. The cost is durability: if GreptimeDB crashes, acknowledged writes that have not reached the object store yet are lost.

In `enqueued` mode, `max_unpersisted_bytes` and `max_unpersisted_age` are thresholds for the acknowledged writes not yet stored in the object store: once either is reached, new writes wait. They do not limit how much data a crash can lose during an object store outage, because writes acknowledged before the outage stay in memory until the object store is reachable again, however long that takes.

When GreptimeDB stops in `enqueued` mode, it first stores the acknowledged writes that are not in the object store yet. If that fails, the writes are lost and GreptimeDB reports the error as it stops.

In both modes, data that has already been flushed to SST files is not affected by a crash.

### Write failures and recovery

In `enqueued` mode, if the object store refuses writes with an error that retrying cannot fix, such as denied access or a missing bucket, GreptimeDB keeps the acknowledged writes in memory and keeps trying to store them, waiting up to 30 seconds between attempts. A crash during this time loses them. Until an attempt succeeds, new writes fail at once with a retryable error, which HTTP ingestion APIs such as InfluxDB line protocol return as status 503. `greptime_logstore_object_store_wal_failing` is 1 during this time, so alert when it is above 0, and the logs show the object store error. After you fix the cause, for example the credentials or the bucket, writes resume without a restart.

In `durable` mode, the same errors make the affected writes fail.

## Latency and request cost

Every write to the object store is one request, which affects both latency and cost:

- Start with the default options, including `ack_mode = "durable"`, and change them only when measurements of your workload show a need.
- GreptimeDB writes buffered data to the object store every `flush_interval`, or earlier when the buffer reaches `max_batch_bytes`. At the default `100ms`, the timer alone produces up to 10 requests per second per node; under heavy load, writes triggered by `max_batch_bytes` add more.
- In `durable` mode, a client that sends one small write at a time usually waits for the next `flush_interval` on every write, so `flush_interval` limits how many such writes it completes per second. A write that reaches `max_batch_bytes` on its own is sent without waiting for the timer.
- A shorter `flush_interval` lowers the latency of `durable` writes when writes are sparse, and raises the number of requests in proportion. For example, `10ms` allows up to 100 timer-triggered requests per second per node.
- If a single writer needs more throughput, use `enqueued` mode and accept its durability trade-off. A shorter `flush_interval` alone does not remove the latency of the object store request.

## Corrupted data

`on_corrupted_segment` decides what happens when GreptimeDB finds corrupted data in the WAL while replaying it, for example at startup:

- **`skip`** (default): GreptimeDB skips the corrupted data, logs a warning and increments `greptime_logstore_object_store_wal_skipped_segments_total`. The affected region opens, but its unflushed writes in the corrupted data are lost. Other regions are not affected.
- **`fail`**: the affected region fails to open.

If a WAL file is damaged in a way that cannot be limited to one region, for example a truncated file, GreptimeDB fails to start regardless of this option.

## Garbage collection

GreptimeDB deletes WAL data automatically once it has been flushed to SST files, or once its table has been dropped. There is nothing to configure.

Things to know:

- Old WAL data is deleted after the next write that follows a flush, so an instance that receives no writes keeps its old WAL data until it receives writes again.
- A table that keeps receiving writes but is rarely flushed prevents WAL data from being deleted, also for other tables. This increases storage usage and startup time. Flush such tables regularly, for example with [`ADMIN flush_table`](/reference/sql/admin.md).
- If `greptime_logstore_object_store_wal_indexed_objects` keeps growing while `greptime_logstore_object_store_wal_deleted_objects_total` stays the same, garbage collection is not making progress. Look for such a table, or for tables dropped during a crash of an earlier version, as described in [Limitations](#limitations).
- A crash while GreptimeDB drops a table or a database can leave WAL data behind. After a restart, GreptimeDB checks for such drops every 10 minutes. Once a drop is at least 10 minutes old, GreptimeDB releases its WAL data, which can then be deleted like that of any other dropped table.

## Limitations

- **Standalone only in open-source GreptimeDB**: cluster mode is available only in GreptimeDB Enterprise, as a preview. See [Object Store WAL for Clusters](/enterprise/deployments-administration/object-store-wal.md).
- **One instance per location**: two instances that use the same storage provider and `prefix` can fail to start, or one of them can stop accepting writes. An increase of `greptime_logstore_object_store_wal_create_conflicts_total` is a sign of this.
- **Unrecoverable errors**: after an unrecoverable error, such as finding data written by another instance, the WAL rejects all writes until GreptimeDB restarts, and `greptime_logstore_object_store_wal_poisoned_total` increases. Check the logs before you restart. Denied access or a missing bucket is not such an error: in `enqueued` mode GreptimeDB keeps retrying, see [Write failures and recovery](#write-failures-and-recovery).
- **No switching of an existing instance**: a table keeps the WAL provider it was created with. Tables created under `raft_engine` or `kafka` cannot be opened after you switch an instance to `experimental_object_store`, and the reverse is also true. GreptimeDB reports `Incompatible WAL provider change` and, by default, fails to start. Even if the tables are flushed before the switch, they still cannot be opened. Choose the WAL provider when you create the instance.
- **No prefix change**: tables also keep the WAL `prefix` they were created with. After `prefix` is changed, they fail to open with the error `Object store WAL prefix mismatch`.
- **WAL location changes**: changing `storage_provider`, or the bucket or root of the storage provider it names, requires copying the WAL files to the new location first, see [Move the WAL](#move-the-wal). Without the copy, or after the files are deleted, the affected tables fail to open when GreptimeDB finds that their history is missing, and by default GreptimeDB fails to start. GreptimeDB does not detect every wrong location.
- **Tables dropped during a crash of v1.4.0-beta.3 or earlier**: if one of these versions crashed while dropping a table or a database, or crashed after the WAL could not record a drop and before the object store accepted writes again, the WAL data of the dropped tables is never deleted, not even after an upgrade, and keeps other old WAL data from being deleted too. You can recognize this when `greptime_logstore_object_store_wal_indexed_objects` only grows while `greptime_logstore_object_store_wal_deleted_objects_total` stays the same.
