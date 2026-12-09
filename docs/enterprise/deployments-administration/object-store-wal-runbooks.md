---
keywords: [enterprise, cluster, object store WAL, alerts, Prometheus, runbook, region failover, preview]
description: Metrics, example Prometheus alert rules and runbooks for the object store WAL of a GreptimeDB Enterprise cluster, and what clients see during a failover.
---

# Object Store WAL Alerts and Runbooks

:::warning Preview

The object store WAL in cluster mode is a preview feature of GreptimeDB Enterprise. Read [Object Store WAL for Clusters](/enterprise/deployments-administration/object-store-wal.md) first. This page assumes the terms and requirements described there.

:::

This page lists the metrics to watch, example alert rules, what clients see during a failover, and what to do when an alert fires. Datanodes export all metrics below on their `/metrics` endpoint.

## Metrics

| Metric | Type | Meaning |
| --- | --- | --- |
| `greptime_logstore_object_store_wal_poisoned_total` | Counter | The WAL hit an error it cannot recover from. It rejects all writes until the Datanode restarts. |
| `greptime_mito_tail_replay_failure_total` | Counter | Failed attempts to replay WAL tails. A failed replay is retried after a delay of at most 30 seconds, so a replay that keeps failing keeps increasing it. |
| `greptime_logstore_object_store_wal_create_failures_total` | Counter | WAL objects that the object store did not confirm. In `durable` mode the writes waiting for the object fail. In `enqueued` mode the upload is repeated. |
| `greptime_logstore_object_store_wal_create_conflicts_total` | Counter | WAL uploads that found an object with different content at the same path. See [The WAL is poisoned](#the-wal-is-poisoned). |
| `greptime_logstore_object_store_wal_failing` | Gauge | `enqueued` mode only. 1 while the object store refuses uploads with an error that retrying cannot fix, such as denied access. New writes are rejected meanwhile. |
| `greptime_logstore_object_store_wal_rejected_appends_total` | Counter | Writes rejected while `failing` is 1. |
| `greptime_logstore_object_store_wal_stalled_appends_total` | Counter | Writes held back because uploads do not keep up. In `enqueued` mode, also writes held back because the backlog reached `max_unpersisted_bytes` or `max_unpersisted_age`. |
| `greptime_logstore_object_store_wal_stalled_append_seconds` | Histogram | How long held-back writes wait. |
| `greptime_logstore_object_store_wal_seal_to_durable_seconds` | Histogram | Time from batching writes until the object store stores them, including retries. |
| `greptime_logstore_object_store_wal_io_permission_unavailable` | Gauge | 1 while the Datanode has no valid lease from Metasrv. The WAL then neither uploads nor deletes objects. |
| `opendal_http_status_errors_total` | Counter | Object store requests that returned an HTTP error status, including requests that were retried. Labels include `operation`, `status_code`, `namespace` (the bucket) and `root`. |
| `opendal_operation_errors_total` | Counter | Object store operations that still failed after retries. The `error` label holds the error kind, such as `RateLimited` or `PermissionDenied`. |

The `opendal_*` metrics cover all object store requests of the Datanode, including table data. They show the WAL alone only if its `storage_provider` uses a bucket or root that holds no table data.

No metric shows which regions have a pending WAL tail, how long a region has waited for its replay, or how many reads were rejected because of it.

### Missing series

Many of these metrics appear on `/metrics` only after their first event. On a healthy Datanode, `greptime_logstore_object_store_wal_poisoned_total`, `greptime_mito_tail_replay_failure_total` and `greptime_logstore_object_store_wal_failing` are missing, and each `opendal_*` label combination appears with its first error. The rules below are written for that:

- `increase(metric[5m]) > 0` does not fire on the event that creates the series. Prometheus has no earlier sample, so it does not see the step from 0 to 1. It fires on the next event, so use it only for events that repeat while the problem persists.
- `metric > 0` fires as soon as the series appears. A counter keeps its value until the Datanode restarts, so the alert keeps firing until then.
- Do not use `absent(metric)`. It fires on every healthy Datanode, where the series is missing, and stops firing when the event happens.

## Alert rules

These example Prometheus rules are not built in. Adjust the durations and severities to your environment.

```yaml
groups:
  - name: greptimedb-object-store-wal
    rules:
      # Fires on the first event. Resolves when the Datanode restarts.
      - alert: ObjectStoreWalPoisoned
        expr: greptime_logstore_object_store_wal_poisoned_total > 0
        labels:
          severity: critical
      # A failed replay is retried after at most 30 seconds.
      - alert: WalTailReplayFailing
        expr: increase(greptime_mito_tail_replay_failure_total[5m]) > 0
        for: 5m
        labels:
          severity: critical
      # enqueued mode: writes are rejected.
      - alert: ObjectStoreWalFailing
        expr: greptime_logstore_object_store_wal_failing > 0
        for: 1m
        labels:
          severity: critical
      - alert: ObjectStoreWalCreateFailures
        expr: increase(greptime_logstore_object_store_wal_create_failures_total[5m]) > 0
        for: 5m
        labels:
          severity: warning
      - alert: ObjectStoreWalStalled
        expr: increase(greptime_logstore_object_store_wal_stalled_appends_total[5m]) > 0
        for: 10m
        labels:
          severity: warning
      - alert: ObjectStoreThrottled
        expr: sum by (instance) (increase(opendal_http_status_errors_total{status_code=~"429|503"}[5m])) > 0
        for: 10m
        labels:
          severity: warning
```

Object stores report throttling with different status codes. Amazon S3 returns 503 (`SlowDown`). Check the documentation of your object store and adjust `status_code`.

## During a failover

When a Datanode fails, clients see two phases:

1. **Until Metasrv moves the regions**, the Frontend still sends requests for them to the failed Datanode. Reads and writes of these regions fail with error code 1003 (`Internal`, HTTP status 500).
2. **After the move**, writes are accepted. Reads fail with error code 4008 (HTTP status 503) and `Region <region_id> still has WAL tails to recover` until the tail is replayed.

In one test with default settings, a small dataset and a Datanode killed with `kill -9`, the first phase lasted about 14 to 16 seconds and the second about 2 to 3.5 seconds, most of it waiting for the next lease. These are observations from one test, not guarantees. They grow with larger tails, more regions and a slower or throttled object store. Clients should retry both errors with backoff.

After a Metasrv starts or becomes the leader, it detects the failure of a region only after the Datanode that leads it has sent a heartbeat, or after `region_failure_detector_initialization_delay` (10 minutes by default), when it registers all regions from the table routes. If a Datanode is already down when Metasrv starts, or fails before its first heartbeat to the new leader, its regions are failed over only after this delay. Regions of tables created later are registered when the table is created.

## Runbooks

### The WAL is poisoned

Alert: `ObjectStoreWalPoisoned`.

- **Meaning**: the WAL of this Datanode hit an error it cannot recover from. Until the Datanode restarts, every write to its regions that use the WAL fails. In `enqueued` mode, acknowledged writes that were not uploaded yet are lost. The usual cause is another process writing to the same WAL directory, for example two processes with the same node ID.
- **Confirm**: the Datanode log shows the cause of the failed writes, for example `WAL object already exists with different content`. If `greptime_logstore_object_store_wal_create_conflicts_total` increased too, another process probably wrote to this directory.
- **Act**: make sure that no other process runs with the same node ID. Check every host and Pod that could have started one, and confirm that the old process has exited. Then restart the Datanode. If it fails to start, contact Greptime support.
- **Do not**: delete or edit objects in the WAL directory, start a second process for the same node ID, or switch the Datanode to Noop WAL.

### A tail replay keeps failing

Alert: `WalTailReplayFailing`.

- **Meaning**: a region cannot replay the WAL tail that the previous Datanode wrote. Reads of the region fail with `still has WAL tails to recover`, the region is not compacted, and the WAL of the previous Datanode cannot be fully reclaimed.
- **Confirm**: the log of the Datanode that now leads the region shows `Failed to replay the pending WAL tails of region <region>`. Its cause names the source node, for example `Failed to read the WAL of node 1 for region ...`, and the object store error below it, for example `Failed to read WAL object, path: ...`. A query that reads the region fails with error code 4008.
- **Act**: fix the cause. Common ones are missing read or list permission on the directories of other Datanodes, a different bucket or root on this Datanode, and object store errors. GreptimeDB retries by itself, so no restart is needed.
- **Do not**: set `accept_missing_history = true`, delete the WAL directory of the previous Datanode, or run `ADMIN discard_pending_tails` while the WAL can still be read.

If the cause shows that the WAL of the source node is missing or damaged, for example `Source WAL prefix <prefix> on <storage> does not hold the history of region ...`, and it cannot be restored, see the next section.

### Discard a tail

There is no alert for this. It is a decision for a person after the replay has failed and the WAL has been found unrecoverable.

- **What is lost**: every acknowledged write that exists only in the discarded tails. These are the writes that the source node accepted for the region and that were neither flushed nor replayed before the discard. With a table name, the tails of that node in every region of the table are discarded, including tails that could still be replayed.
- **Before**: record the region ID, the node ID and the log lines that show why the WAL cannot be read. Take both IDs from the same `Failed to replay the pending WAL tails of region` error, as described in [Discard a tail that cannot be replayed](/enterprise/deployments-administration/object-store-wal.md#discard-a-tail-that-cannot-be-replayed). Follow the steps there.
- **After**: the statement returns the number of discarded tails, and the log shows `Discarded the pending WAL tails of region <region> from node <node_id>`. Run a query that reads the region. If it still fails with `still has WAL tails to recover`, the region has tails from another node; check the log again.

### Object store errors or throttling

Alerts: `ObjectStoreWalCreateFailures`, `ObjectStoreThrottled`.

- **Meaning**: the object store refuses, fails or throttles requests. In `durable` mode, writes fail when their WAL object cannot be stored. Replays slow down or fail, so reads are rejected for longer after a failover. Throttling can also make regions reject writes for a short time, see [Availability](/enterprise/deployments-administration/object-store-wal.md#availability).
- **Confirm**: check `opendal_http_status_errors_total` by `status_code` and `operation`, and `opendal_operation_errors_total` by `error`. The Datanode log shows messages such as `Failed to write WAL object, path: ...` with the error of the object store.
- **Act**: for denied access, fix the credentials or the bucket policy. For throttling, ask your provider to raise the request limits of the bucket, or reduce the request rate. The timer alone makes each Datanode store up to one WAL object every `flush_interval`, so a `flush_interval` below the default `100ms` raises the request rate.
- **Do not**: switch to Noop WAL or another WAL provider to get around the errors. See [Known limitations](/enterprise/deployments-administration/object-store-wal.md#known-limitations).

### The `enqueued` backlog fills up

Alerts: `ObjectStoreWalStalled`, `ObjectStoreWalFailing`.

- **Meaning**: in `enqueued` mode, acknowledged writes wait in memory until they are uploaded. If uploads do not keep up, the backlog reaches `max_unpersisted_bytes` or `max_unpersisted_age` and new writes wait. If the object store refuses uploads with an error such as denied access or a missing bucket, `failing` is 1 and new writes fail with a retryable error, HTTP status 503. A crash or a takeover by another Datanode loses the acknowledged writes in the backlog.
- **Confirm**: check `greptime_logstore_object_store_wal_seal_to_durable_seconds` for slow uploads, and `opendal_http_status_errors_total` for errors. With `failing`, the log shows `Object store WAL cannot upload its backlog of <n> objects` and later `Object store WAL still cannot upload its backlog`. If `greptime_logstore_object_store_wal_io_permission_unavailable` is 1, the Datanode has lost its lease from Metasrv and does not upload. The log then shows `Object store WAL I/O permission unavailable`. Check the connection between the Datanode and Metasrv.
- **Act**: fix the object store, the credentials or the connection to Metasrv. Writes resume without a restart, and the log shows `Object store WAL is no longer failing`. If uploads are slow without errors, check the latency and request limits of the object store.
- **Do not**: restart or stop the Datanode while it cannot upload. On stop it tries to upload the backlog first, and loses it if that fails. Do not raise `max_unpersisted_bytes` or `max_unpersisted_age` to get rid of the stalls. That keeps more acknowledged writes in memory, where a crash loses them.
