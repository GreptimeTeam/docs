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
| `greptime_logstore_object_store_wal_poisoned_total` | Counter | The WAL hit an error it cannot recover from. It rejects every write that needs this WAL until the Datanode restarts. |
| `greptime_mito_tail_replay_failure_total` | Counter | Failed attempts to replay WAL tails. A failed replay is retried after a delay of at most 30 seconds, so a replay that keeps failing keeps increasing it. |
| `greptime_logstore_object_store_wal_create_failures_total` | Counter | Attempts to create a WAL object that the object store did not confirm. The same object can fail more than once. In `durable` mode the writes waiting for the object fail. In `enqueued` mode the upload is repeated. |
| `greptime_logstore_object_store_wal_create_conflicts_total` | Counter | WAL uploads that found an object with different content at the same path. See [The WAL is poisoned](#the-wal-is-poisoned). |
| `greptime_logstore_object_store_wal_failing` | Gauge | `enqueued` mode only. 1 while the object store refuses uploads with an error that retrying cannot fix, such as denied access. New writes that need this WAL are rejected meanwhile. |
| `greptime_logstore_object_store_wal_rejected_appends_total` | Counter | Writes rejected while `failing` is 1. |
| `greptime_logstore_object_store_wal_stalled_appends_total` | Counter | Writes held back because uploads do not keep up. In `enqueued` mode, also writes held back because the backlog reached `max_unpersisted_bytes` or `max_unpersisted_age`. |
| `greptime_logstore_object_store_wal_stalled_append_seconds` | Histogram | How long held-back writes wait. |
| `greptime_logstore_object_store_wal_seal_to_durable_seconds` | Histogram | Time from batching writes until the object store stores them, including retries. |
| `greptime_logstore_object_store_wal_io_permission_unavailable` | Gauge | 1 while the Datanode has no valid lease from Metasrv. The WAL then neither uploads nor deletes objects. |
| `opendal_http_status_errors_total` | Counter | Object store requests that returned an HTTP error status, including requests that were retried. Labels include `operation`, `status_code`, `namespace` (the bucket or container) and `root`. |
| `opendal_operation_errors_total` | Counter | Object store operations that still failed after retries. The `error` label holds the error kind, such as `RateLimited` or `PermissionDenied`. |

The `opendal_*` metrics cover all object store requests of the Datanode, including table data. They show the WAL alone only if the WAL uses a storage provider that holds no table data and differs from the table data storage in `scheme`, `namespace` or `root`.

No metric shows which regions have a pending WAL tail, how long a region has waited for its replay, or how many reads were rejected because of it.

### Missing series

Many of these metrics appear on `/metrics` only after their first event in the current Datanode process. Until then, `greptime_logstore_object_store_wal_poisoned_total`, `greptime_mito_tail_replay_failure_total` and `greptime_logstore_object_store_wal_failing` are missing, and each label combination of `opendal_http_status_errors_total` and `opendal_operation_errors_total` appears with its first error. Once a series exists, it stays until the Datanode restarts: a counter keeps its value after the problem is resolved, and `failing` returns to 0. The rules below are written for that:

- Within one Datanode process, `increase(metric[5m]) > 0` needs a rise between two samples in the range. A restart resets the counters. `increase()` treats a drop as a reset and adds up the growth before and after it within the range, so an alert soon after a restart can include events of the previous process. With one sample in the range, `increase()` returns no result. With two equal samples, it returns 0, which `> 0` filters out. The first scraped value of a new series has no earlier sample, so the events before that scrape are not seen, and the expression becomes true only on a later rise. An alert with `for` fires once the expression has stayed true that long. Use such rules only for events that repeat while the problem persists.
- `metric > 0` on a counter, such as `greptime_logstore_object_store_wal_poisoned_total`, is true from the first scrape that sees the series until the Datanode restarts. On a gauge, such as `greptime_logstore_object_store_wal_failing`, an alert fires only while Prometheus sees a positive value for the `for` duration of the rule, so an episode shorter than that is missed.
- Do not alert on `absent(metric)`. A missing series is the normal state, and `absent()` returns a result, without an `instance` label, only when no target exports the series at all. It cannot tell which Datanode is affected, and it stops as soon as any Datanode has the event.

## Alert rules

These example Prometheus rules are not built in. Adjust the durations and severities to your environment. Standalone instances export the same `greptime_logstore_object_store_wal_*` metrics. If the same Prometheus also scrapes standalone instances or other clusters, add the selector for the Datanode job to every rule, as in the last one.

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
      # Detects writes that keep being held back, not one write that waits.
      - alert: ObjectStoreWalStalled
        expr: increase(greptime_logstore_object_store_wal_stalled_appends_total[5m]) > 0
        for: 10m
        labels:
          severity: warning
      # Throttling or unavailability, for table data and the WAL alike.
      # Replace <datanode job> with the job that scrapes the Datanodes.
      - alert: ObjectStoreThrottledOrUnavailable
        expr: sum by (job, instance) (increase(opendal_http_status_errors_total{job="<datanode job>", status_code=~"429|503"}[5m])) > 0
        for: 10m
        labels:
          severity: warning
```

Object stores report throttling with different status codes. Amazon S3 returns 503 with the error code `SlowDown`, but 503 can also mean that the service is unavailable. Check the documentation of your object store and adjust `status_code`. Other applications that use OpenDAL export the same metric, so keep the selector on the Datanode job. Keep the labels that identify the cluster in `by (...)`: if several clusters share one job, add their cluster label, for example `sum by (cluster, job, instance)`. If the WAL uses a storage provider of its own, add the labels that tell it apart from the table data storage to the selector: `scheme`, `namespace` (the bucket or container) or `root`. If all three are the same as for the table data, the metric cannot separate the WAL.

`WalTailReplayFailing` assumes that a replay attempt fails within a few minutes. If each attempt takes longer than the 5-minute range, for example with a large tail or a slow object store, the alert can stay silent. If reads keep failing with code 4008, check the replay errors in the log even when the alert is silent, and fit the range and `for` to the attempt times you observe.

`greptime_logstore_object_store_wal_stalled_appends_total` counts writes when they start to wait. While one write waits, the WAL takes no further writes, so if uploads stop completely the counter increases once and `ObjectStoreWalStalled` can stay silent. The Datanode then completes no writes that need the WAL, and `greptime_logstore_object_store_wal_created_objects_total` stays flat, as it does on an idle Datanode. This counter counts successful uploads only and is missing until the first upload succeeds. To tell a stall from an idle Datanode, check whether clients have writes that wait or time out while no upload succeeds. `rate(greptime_mito_write_rows_total[5m])` is context only: it counts all rows the Datanode wrote, including writes that skip the WAL, and its range can include writes from before the stall.

## During a failover

This section applies when `enable_region_failover = true` is set on Metasrv and the cluster is not in [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md#check-maintenance-mode-status), which pauses failover. When a Datanode fails, clients see two phases:

1. **Until Metasrv moves the regions**, the Frontend still sends requests for them to the failed Datanode. These requests fail because the Datanode cannot be reached. In the test below, reads and writes failed with error code 1003 (`Internal`, HTTP status 500). Requests that time out or are cancelled can return other codes.
2. **After the move**, writes are accepted. Reads of a data region that has a WAL tail to replay fail with error code 4008 (HTTP status 503) and `Region <region_id> still has WAL tails to recover` until the tail is replayed. Metadata regions of the metric engine have no such phase, see [How it works](/enterprise/deployments-administration/object-store-wal.md#how-it-works).

In one test with the default `heartbeat_interval` and failure detection settings, a small dataset and a Datanode killed with `kill -9`, the first phase lasted about 14 to 16 seconds and the second about 2 to 3.5 seconds, most of it waiting for the next lease. These are observations from one test, not guarantees. The first phase depends on failure detection and leases. The second can be longer with larger tails or slower object store reads.

Clients should retry reads with backoff. A write that failed may still have been stored in part, for example the rows of regions on other Datanodes. If you can tell which rows are missing, resend only those, with their original timestamps and values. If you resend the whole write, use the same rows, including their timestamps and values. Even then, in a table that deduplicates rows, a resent row can overwrite newer values written meanwhile. In [append-only tables](/user-guide/deployments-administration/performance-tuning/design-table.md#deduplication-and-append-only), resending creates duplicate rows. If the server fills in the timestamp, for example from a column default, a resent row can get a different timestamp and become another row. Check what was stored before you resend.

After a Metasrv becomes the leader, it detects the failure of a region only after the Datanode that leads the region has reported it in a heartbeat, or once `region_failure_detector_initialization_delay` (10 minutes by default) has passed since it became the leader, when it registers the leaders of all regions from the table routes. If a Datanode is already down when the Metasrv becomes the leader, or fails before its first heartbeat to the new leader, its regions are failed over only after this delay. The exception is regions of tables that the new leader created, which are registered when the table is created.

## Runbooks

### The WAL is poisoned

Alert: `ObjectStoreWalPoisoned`.

- **Meaning**: the WAL of this Datanode hit an error it cannot recover from. Until the Datanode restarts, every write that needs this WAL fails. In `enqueued` mode, the WAL also drops its backlog of acknowledged writes that were not uploaded yet; those not flushed to SST files are lost when the Datanode restarts. The error in the Datanode log names the cause. One possible cause is another process writing to the same WAL directory, for example two processes with the same node ID.
- **Confirm**: the Datanode log shows the cause of the failed writes, for example `WAL object already exists with different content`. If `greptime_logstore_object_store_wal_create_conflicts_total` increased too, another process probably wrote to this directory.
- **Act**: check every host and Pod that could have started another process with the same node ID. If two processes are still running, stop writes to the cluster and contact Greptime support before you stop either of them, because each can hold writes in memory that the other does not have. Once only this Datanode runs with the node ID, note that restarting the Datanode loses the writes on this Datanode that are neither flushed to SST files nor in the WAL: in `enqueued` mode the dropped backlog, and in both modes any rows written with the WAL skipped (`skip_wal`). To keep them, stop all writes to the regions of this Datanode, including writes that skip the WAL for a session or a single request, keep them stopped until the restart, and flush the regions that this Datanode leads with [`ADMIN flush_region`](/reference/sql/admin.md) before you restart. Find the regions in [`REGION_PEERS`](/reference/sql/information-schema/region-peers.md), where `peer_id` is its node ID and `is_leader` is `Yes`. Run the statement for each region until it succeeds. On a poisoned WAL, a flush that stores data can still return an error, because the WAL cleanup after it fails. Once the region has nothing left in memory, the statement succeeds at once. A success therefore means that the data the region now holds in memory on this Datanode is in SST files. It does not bring back writes that were lost before, for example when the region moved or was reopened after the WAL was poisoned. If a region keeps failing, may have moved or been reopened since the WAL was poisoned, or you cannot accept losing these writes, contact Greptime support before you restart. Otherwise, restart the Datanode. If it fails to start, contact Greptime support.
- **Do not**: delete or edit objects in the WAL directory, start a second process for the same node ID, or switch the Datanode to Noop WAL.

### A tail replay keeps failing

Alert: `WalTailReplayFailing`.

- **Meaning**: a region cannot replay the WAL tail that the previous Datanode wrote. Reads of the region fail with `still has WAL tails to recover`, the region is not compacted, and the WAL of the previous Datanode cannot be fully reclaimed.
- **Confirm**: the log of the Datanode that now leads the region shows `Failed to replay the pending WAL tails of region <region>`. Its cause usually names the source node, for example `Failed to read the WAL of node 1 for region ...`, with the object store error below it, for example `Failed to read WAL object, path: ...`. A query that reads the region fails with error code 4008. The counter has no region label, so before you treat this as one replay that keeps failing, check that the log repeats the error for the same region and that reads of that region still fail.
- **Act**: fix the cause. Common ones are missing read or list permission on the directories of other Datanodes, and object store errors. GreptimeDB retries by itself, and the replay continues without a restart once this Datanode can read the WAL. If this Datanode uses a different bucket or root from the others, see [Configuration](/enterprise/deployments-administration/object-store-wal.md#configuration) and contact Greptime support before you change its WAL location, see [Known limitations](/enterprise/deployments-administration/object-store-wal.md#wal-provider-and-versions).
- **Do not**: set `accept_missing_history = true`, delete the WAL directory of the previous Datanode, or run `ADMIN discard_pending_tails` while the tail can still be replayed or the WAL restored, for example when the failure is a temporary access problem.

If the cause names no source node, do not discard anything and contact Greptime support. If it names one and shows that its WAL is missing or damaged, for example `Source WAL prefix <prefix> on <storage> does not hold the history of region ...`, and the WAL cannot be restored, see the next section.

### Discard a tail

There is no alert for this. It is a decision for a person after the replay has failed and the WAL has been found unrecoverable.

- **What is lost**: every acknowledged write that exists only in the discarded tails. These are the writes that the source node accepted for the region and that were neither flushed nor replayed before the discard. With a table name, the tails of that node in every region of the table are discarded, including tails that could still be replayed.
- **Before**: record the region ID, the node ID and the log lines that show why the WAL cannot be read. Take both IDs from the same `Failed to replay the pending WAL tails of region` error, as described in [Discard a tail that cannot be replayed](/enterprise/deployments-administration/object-store-wal.md#discard-a-tail-that-cannot-be-replayed). Follow the steps there.
- **After**: for a region, the statement returns the number of discarded tails. If it is greater than 0, the log shows `Discarded the pending WAL tails of region <region> from node <node_id>`. 0 means that nothing matched and nothing was discarded; the log shows `Region <region> has no pending tails from node <node_id>`. Run a query that reads the region. If it still fails with `still has WAL tails to recover`, check the region ID in the error: a query also fails for other regions it reads. If it is the same region, find the region and the source node in its current replay error in the log before you consider another discard. If the statement with a table name returns an error, some regions may already have discarded their tails: check each region of the table this way before you consider running it again.

### Object store errors or throttling

Alerts: `ObjectStoreWalCreateFailures`, `ObjectStoreThrottledOrUnavailable`, and `ObjectStoreWalStalled` in `durable` mode.

- **Meaning**: the object store refuses, fails or throttles requests. In `durable` mode, writes fail when their WAL object cannot be stored, and wait when uploads are slow. Replays slow down or fail, so reads are rejected for longer after a failover. Throttling can also make regions reject writes for a short time, see [Availability](/enterprise/deployments-administration/object-store-wal.md#availability).
- **Confirm**: `opendal_http_status_errors_total` counts HTTP responses with an error status, and `opendal_operation_errors_total` counts operations that still failed after retries. Check the first by `status_code` and `operation`, and the second by `error`. Both include table data unless the storage labels tell the WAL apart. A WAL write that failed shows in the Datanode log as `Failed to write WAL object, path: ...` with the error of the object store, for example `SlowDown`. For waiting writes, check how long uploads take with `greptime_logstore_object_store_wal_seal_to_durable_seconds`. Find the reason for HTTP errors in the request logs or metrics of your object store, and confirm throttling before you change request limits.
- **Act**: for denied access, fix the credentials or the bucket policy. For throttling, ask your provider to raise the request limits of the bucket, or reduce the request rate. The timer stores up to one WAL object per Datanode every `flush_interval`, so under load a `flush_interval` below the default `100ms` can raise the request rate. Check the request rate before you change it.
- **Do not**: switch to Noop WAL or another WAL provider to get around the errors. See [Known limitations](/enterprise/deployments-administration/object-store-wal.md#known-limitations).

### The `enqueued` backlog fills up

Alerts: `ObjectStoreWalStalled` in `enqueued` mode, `ObjectStoreWalFailing`.

- **Meaning**: in `enqueued` mode, acknowledged writes wait in memory until they are uploaded. If uploads do not keep up, the backlog reaches `max_unpersisted_bytes` or `max_unpersisted_age` and new writes that use this WAL wait. If the Datanode has also lost its lease from Metasrv, these writes fail at once instead, and the stall counter does not increase. If the object store refuses uploads with an error such as denied access or a missing bucket, `failing` is 1 and new writes that use this WAL fail with a retryable error, HTTP status 503. Writes in the backlog that were not flushed to SST files are lost if the Datanode crashes, and those of a region are lost if another Datanode takes that region over.
- **Confirm**: check how long uploads take, for example `histogram_quantile(0.99, rate(greptime_logstore_object_store_wal_seal_to_durable_seconds_bucket[5m]))`. This histogram and `greptime_logstore_object_store_wal_created_objects_total` count only uploads that the object store confirmed. Compare successive samples of the counter from the same Datanode process during the wait: if they do not increase, no upload was confirmed between them. Across a restart, flat values prove nothing, because the counter starts again. `greptime_logstore_object_store_wal_create_failures_total` and the log show whether uploads are being attempted and failing. Check `opendal_http_status_errors_total` for errors. With `failing`, the log shows `Object store WAL cannot upload its backlog of <n> objects` and later `Object store WAL still cannot upload its backlog`. If `greptime_logstore_object_store_wal_io_permission_unavailable` is 1, the Datanode has lost its lease from Metasrv and does not upload. The log then shows `Object store WAL I/O permission unavailable`. Check the connection between the Datanode and Metasrv.
- **Act**: fix the object store, the credentials or the connection to Metasrv. Writes resume without a restart. After `failing`, the log shows `Object store WAL is no longer failing`; otherwise, check that writes complete and `greptime_logstore_object_store_wal_created_objects_total` increases again. If uploads are slow without errors, check the latency and request limits of the object store.
- **Do not**: restart or stop the Datanode while it cannot upload. On stop it tries to upload the backlog first; if that fails, the writes in it that were not flushed are lost. Do not raise `max_unpersisted_bytes` or `max_unpersisted_age` to get rid of the stalls. That keeps more acknowledged writes in memory, where a crash loses them.
