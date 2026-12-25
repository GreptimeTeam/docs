---
keywords: [enterprise, cluster, object store WAL, alerts, Prometheus, runbook, region failover, preview]
description: Metrics, example Prometheus alert rules and runbooks for the object store WAL of a GreptimeDB Enterprise cluster, and what clients see during a failover.
---

# Object Store WAL Alerts and Runbooks

:::warning Preview

The object store WAL in cluster mode is a preview feature of GreptimeDB Enterprise. Read [Object Store WAL for Clusters](/enterprise/deployments-administration/object-store-wal.md) first. This page assumes the terms and requirements described there.

:::

This page lists the metrics to watch, example alert rules, what clients see during a failover, what to do when an alert fires, and how to find out why writes are slow. Datanodes export all metrics below on their `/metrics` endpoint.

## Metrics

| Metric | Type | Meaning |
| --- | --- | --- |
| `greptime_logstore_object_store_wal_poisoned_total` | Counter | The WAL hit an error it cannot recover from. It rejects every write that needs this WAL until the Datanode restarts. |
| `greptime_mito_tail_replay_failure_total` | Counter | Failed attempts to replay WAL tails. A failed replay is retried after a backoff of at most 30 seconds, but attempts can be further apart, for example with a slow object store or when all replay slots are busy. A replay that keeps failing keeps increasing it. |
| `greptime_logstore_object_store_wal_create_failures_total` | Counter | Attempts to create a WAL object that the object store did not confirm. The same object can fail more than once. In `durable` mode the writes waiting for the object fail. In `enqueued` mode the upload is repeated. |
| `greptime_logstore_object_store_wal_create_conflicts_total` | Counter | WAL uploads that found an object with different content at the same path. See [The WAL is poisoned](#the-wal-is-poisoned). |
| `greptime_logstore_object_store_wal_failing` | Gauge | `enqueued` mode only. 1 while the object store refuses uploads with an error that retrying cannot fix, such as denied access. New writes that need this WAL are rejected meanwhile. |
| `greptime_logstore_object_store_wal_rejected_appends_total` | Counter | WAL appends, handoffs and permanent releases rejected while `failing` is 1. |
| `greptime_logstore_object_store_wal_stalled_appends_total` | Counter | Writes held back because uploads do not keep up. In `enqueued` mode, also writes held back because the backlog reached `max_unpersisted_bytes` or `max_unpersisted_age`. |
| `greptime_logstore_object_store_wal_stalled_append_seconds` | Histogram | How long held-back writes wait. |
| `greptime_logstore_object_store_wal_seal_to_durable_seconds` | Histogram | Time from batching writes until the object store stores them, including retries. |
| `greptime_logstore_object_store_wal_append_ack_seconds` | Histogram | `durable` mode only. How long a WAL append waits for its acknowledgment. |
| `greptime_logstore_object_store_wal_create_seconds` | Histogram | Time of one conditional create of a WAL object, from issuing it to its result, for every create that returns, successful or not. It includes the retries of the object store client and their backoff, and the read that settles a create the object store refused because the object exists. It excludes the wait for an upload slot and the delay before a repeated attempt. The object the WAL writes when it opens is counted; the conditional create check at startup is not. A create abandoned when the WAL shuts down records nothing. |
| `greptime_logstore_object_store_wal_creates_in_flight` | Gauge | Uploads that hold an upload slot, including uploads that wait to be repeated. A Datanode has 4 upload slots. This is fixed. |
| `greptime_logstore_object_store_wal_sealed_batches` | Gauge | Sealed batches that are not indexed in order yet, including batches being uploaded. The WAL compares this count with a fixed limit to decide whether to hold new writes back. |
| `greptime_logstore_object_store_wal_unpersisted_bytes` | Gauge | `enqueued` mode only, 0 in `durable` mode. Bytes of acknowledged writes that are not durable and indexed yet: the open batch and the sealed batches not indexed yet. A batch that finished uploading still counts until the batches before it are indexed. This is the value compared with `max_unpersisted_bytes`. |
| `greptime_logstore_object_store_wal_object_bytes` | Histogram | Size of each WAL object. |
| `greptime_logstore_object_store_wal_indexed_objects` | Gauge | WAL objects that this Datanode tracks in its WAL index and has not deleted yet. A restart lists all of them and reads their metadata. |
| `greptime_logstore_object_store_wal_created_objects_total` | Counter | Creates of WAL objects that the object store confirmed, including the object the WAL writes when it opens and identical retries. |
| `greptime_logstore_object_store_wal_deleted_objects_total` | Counter | WAL objects that the Datanode deleted because they were no longer needed. |
| `greptime_logstore_object_store_wal_recovery_seconds` | Histogram | Time a successful startup recovery took to rebuild the WAL index. |
| `greptime_mito_tail_replay_elapsed` | Histogram | Time that tail replays spend writing SST files, by `type`. |
| `greptime_mito_tail_replay_bytes_total` | Counter | Bytes of SST files written by tail replays. |
| `greptime_mito_tail_replay_file_total` | Counter | SST files written by tail replays. |
| `greptime_logstore_object_store_wal_read_seconds` | Histogram | Time to read the writes of one region from this Datanode's own WAL, for example when a region opens after a restart. Tail replays from other Datanodes are not included. |
| `greptime_logstore_object_store_wal_io_permission_unavailable` | Gauge | 1 while the Datanode has no valid lease from Metasrv, including before the first grant. The WAL starts no new uploads or deletes; requests in flight may finish. |
| `greptime_mito_write_stage_elapsed` | Histogram | Time each stage of a batch of write requests takes, by `stage`: `prepare_ctx`, `write_wal` and `write_memtable`. |
| `greptime_mito_request_wait_time` | Histogram | Time a request waits before its region worker takes it, by `worker`. |
| `greptime_mito_write_stall_total` | Counter | Write requests that a region worker stalled, for example because of write buffer pressure. |
| `opendal_http_status_errors_total` | Counter | Object store requests that returned an HTTP error status, including requests that were retried. Labels include `operation`, `status_code`, `namespace` (the bucket or container) and `root`. |
| `opendal_operation_errors_total` | Counter | Object store operations that still failed after retries. The `error` label holds the error kind, such as `RateLimited` or `PermissionDenied`. |

When the WAL shuts down, it subtracts its own values from `greptime_logstore_object_store_wal_creates_in_flight`, `greptime_logstore_object_store_wal_sealed_batches` and `greptime_logstore_object_store_wal_unpersisted_bytes`. After the WAL is poisoned, `sealed_batches` and `unpersisted_bytes` drop to 0 at once, and `creates_in_flight` falls as the remaining uploads finish. The cluster metrics dashboard has an **Object Store WAL** row, see [Grafana Dashboards](/user-guide/deployments-administration/monitoring/monitor-cluster-with-prometheus.md#grafana-dashboards).

The `opendal_*` metrics cover all object store requests of the Datanode, including table data. They show the WAL alone only if the WAL uses a storage provider that holds no table data and differs from the table data storage in `scheme`, `namespace` or `root`.

No metric shows which regions have a pending WAL tail, how long a region has waited for its replay, or how many reads were rejected because of it.

### Missing series

The `greptime_logstore_object_store_wal_*` metrics appear on `/metrics` when the WAL opens. They start at 0, and some change at once. For example, `created_objects_total` counts the object that the WAL writes when it opens. Some other series appear only after their first event in the current Datanode process. For example, `greptime_mito_tail_replay_failure_total` appears with the first failed tail replay, and each label combination of `opendal_http_status_errors_total` and `opendal_operation_errors_total` appears with its first error. Once a series exists, it stays until the Datanode restarts. A counter keeps its value after the problem is resolved, and `failing` returns to 0. The rules below are written for that:

- Within one Datanode process, `increase(metric[5m]) > 0` needs a rise between two samples in the range. A restart resets the counters. `increase()` treats a drop as a reset and adds up the growth before and after it within the range, so an alert soon after a restart can include events of the previous process. With one sample in the range, `increase()` returns no result. If there are at least two samples and all of them have the same value, it returns 0, which `> 0` filters out. The first scraped value of a new series has no earlier sample, so `increase()` does not count the events before that scrape, and the expression becomes true only on a later rise. An alert with `for` fires once the expression has stayed true that long. Use such rules only for events that repeat while the problem persists.
- `metric > 0` on a counter, such as `greptime_logstore_object_store_wal_poisoned_total`, is true from the first scrape after the counter rises until the Datanode restarts. On a gauge, such as `greptime_logstore_object_store_wal_failing`, an alert fires only while Prometheus sees a positive value for the `for` duration of the rule, so the alert misses an episode shorter than that.
- Do not alert on `absent(metric)`. Before the first event, a missing `greptime_mito_tail_replay_failure_total` series or a missing series of either OpenDAL error counter is normal, and `absent()` returns a result, without an `instance` label, only when its selector finds no series at evaluation time. It cannot tell which Datanode is affected, and it returns nothing once Prometheus has scraped a matching series from any target.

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
      # A failed replay is retried after a backoff of at most 30 seconds;
      # attempts can be further apart.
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

`greptime_logstore_object_store_wal_stalled_appends_total` counts writes when they start to wait. While one write waits, the WAL takes no further writes, so if uploads stop completely the counter increases once and `ObjectStoreWalStalled` can stay silent. The Datanode then completes no writes that need the WAL, and `greptime_logstore_object_store_wal_created_objects_total` stays flat, as it does on an idle Datanode. This counter counts the conditional creates that the object store confirmed, including the object the WAL writes when it opens and identical retries, so it can be 1 on an idle Datanode. To tell a stall from an idle Datanode, check whether clients have writes that wait or time out while no upload succeeds. `rate(greptime_mito_write_rows_total[5m])` is context only: it counts the rows of writes that got past the WAL step, including rows that skip the WAL and rows of writes that fail afterwards, and its range can include writes from before the stall.

## During a failover

This section applies when `enable_region_failover = true` is set on Metasrv and the cluster is not in [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md#check-maintenance-mode-status), which pauses failover. When a Datanode fails, clients see two phases:

1. **Until Metasrv moves the regions**, the Frontend still sends requests for them to the failed Datanode. These requests fail because the Datanode cannot be reached. In the test below, reads and writes failed with error code 1003 (`Internal`, HTTP status 500). Requests that time out or are cancelled can return other codes.
2. **After the move**, writes are accepted. Reads of a data region that has a WAL tail to replay fail with error code 4008 (HTTP status 503) and `Region <region_id> still has WAL tails to recover` until the tail is replayed. Metadata regions of the metric engine have no such phase, see [How it works](/enterprise/deployments-administration/object-store-wal.md#how-it-works).

In one test with the default `heartbeat_interval` and failure detection settings, a small dataset and a Datanode killed with `kill -9`, the first phase lasted about 14 to 16 seconds and the second about 2 to 3.5 seconds, most of it waiting for the next lease. These are observations from one test, not guarantees. The first phase depends on failure detection and leases. The second can be longer with larger tails or slower object store reads.

Clients should retry reads with backoff. A write that failed may still have been stored in part, for example the rows of regions on other Datanodes. If you can tell which rows are missing, resend only those, with their original timestamps and values. If you resend the whole write, use the same rows, including their timestamps and values. Even then, in a table that deduplicates rows, a resent row can overwrite newer values written meanwhile. In [append-only tables](/user-guide/deployments-administration/performance-tuning/design-table.md#deduplication-and-append-only), resending creates duplicate rows. If the server fills in the timestamp, for example from a column default, a resent row can get a different timestamp and become another row. Check what was stored before you resend.

After a Metasrv becomes the leader, it detects the failure of a region only after the Datanode that leads the region has reported it in a heartbeat, or once `region_failure_detector_initialization_delay` (10 minutes by default) has passed since it became the leader, when it registers the leaders of all regions from the table routes. If a Datanode is already down when the Metasrv becomes the leader, or fails before its first heartbeat to the new leader, its regions are failed over only after this delay. The exception is regions whose detector the new leader has already registered, for example when it created the table or migrated the region.

## Runbooks

### The WAL is poisoned

Alert: `ObjectStoreWalPoisoned`.

- **Meaning**: the WAL of this Datanode hit an error it cannot recover from. Until the Datanode restarts, every write that needs this WAL fails. In `enqueued` mode, the WAL also drops its backlog of acknowledged writes that were not uploaded yet; those not flushed to SST files are lost when the Datanode restarts. The error in the Datanode log names the cause. One possible cause is another process writing to the same WAL directory, for example two processes with the same node ID.
- **Confirm**: the Datanode log shows the cause of the failed writes, for example `WAL object already exists with different content`. If `greptime_logstore_object_store_wal_create_conflicts_total` increased too, another process probably wrote to this directory.
- **Act**: check every host and Pod that could have started another process with the same node ID. If two processes are still running, stop writes to the cluster and contact Greptime support before you stop either of them, because each can hold writes in memory that the other does not have. Once only this Datanode runs with the node ID, decide whether to restart it. A restart loses the writes on this Datanode that are neither flushed to SST files nor in the WAL: in `enqueued` mode the dropped backlog, and in both modes any rows written with the WAL skipped (`skip_wal`). If you cannot accept losing them, contact Greptime support instead of restarting. Otherwise, restart it. If the Datanode fails to start, contact Greptime support.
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

### `enqueued` writes stall or fail

Alerts: `ObjectStoreWalStalled` in `enqueued` mode, `ObjectStoreWalFailing`.

- **Meaning**: in `enqueued` mode, acknowledged writes wait in memory until they are uploaded. If uploads do not keep up, the backlog reaches `max_unpersisted_bytes` or `max_unpersisted_age` and new writes that use this WAL wait. If the Datanode has also lost its lease from Metasrv, these writes fail at once instead, and the stall counter does not increase. If the object store refuses uploads with an error such as denied access or a missing bucket, `failing` is 1 and new writes that use this WAL fail with a retryable error, HTTP status 503. Writes in the backlog that have reached neither the object store nor SST files are lost if the Datanode crashes, and those of a region are lost if another Datanode takes that region over.
- **Confirm**: check how long uploads take, for example `histogram_quantile(0.99, rate(greptime_logstore_object_store_wal_seal_to_durable_seconds_bucket[5m]))`. This histogram counts the uploads that the object store confirmed, and `greptime_logstore_object_store_wal_created_objects_total` counts all confirmed creates, including the object the WAL writes when it opens. Compare successive samples of the counter from the same Datanode process during the wait: if they do not increase, no upload was confirmed between them. Across a restart, flat values prove nothing, because the counter starts again. `greptime_logstore_object_store_wal_create_failures_total` and the log show whether uploads are being attempted and failing. Check `opendal_http_status_errors_total` for errors. With `failing`, the log shows `Object store WAL cannot upload its backlog of <n> objects` and later `Object store WAL still cannot upload its backlog`. If `greptime_logstore_object_store_wal_io_permission_unavailable` is 1, the Datanode has no valid lease from Metasrv, for example before its first grant, and starts no new uploads; uploads in flight may finish. The log then shows `Object store WAL I/O permission unavailable`. Check the connection between the Datanode and Metasrv.
- **Act**: fix the object store, the credentials or the connection to Metasrv. Writes resume without a restart. After `failing`, the log shows `Object store WAL is no longer failing`; otherwise, check that writes complete and `greptime_logstore_object_store_wal_created_objects_total` increases again. If uploads are slow without errors, check the latency and request limits of the object store.
- **Do not**: restart or stop the Datanode while it cannot upload. On stop it tries to upload the backlog first; if that fails, the writes in it that have reached neither the object store nor SST files are lost. Do not raise `max_unpersisted_bytes` or `max_unpersisted_age` to get rid of the stalls. That keeps more acknowledged writes in memory, where a crash loses them.

## Slow writes

To find out why writes are slow, follow these steps in order. Check each Datanode separately, and compare a slow period with a normal one.

### 1. Check whether the WAL is the slow part

A region worker handles write requests in request batches. `greptime_mito_write_stage_elapsed` times each stage of a request batch, by `stage`: `prepare_ctx`, `write_wal` and `write_memtable`. Its buckets are powers of 10 from 10ms, which is too coarse for quantiles. Compare the average time of each stage instead:

```promql
sum by (job, instance, stage) (rate(greptime_mito_write_stage_elapsed_sum{job="<datanode job>"}[5m]))
  / sum by (job, instance, stage) (rate(greptime_mito_write_stage_elapsed_count{job="<datanode job>"}[5m]))
```

As in the alert rules, keep the labels that identify the cluster in `by (...)`.

Then check `greptime_mito_request_wait_time`, the time a request waits before its region worker takes it, by `worker`. A high value means that requests queue while the worker is busy, for example while it waits for a WAL that holds writes back. In `enqueued` mode, the worker then waits at once. In `durable` mode, the WAL queues up to 16 more request batches from all workers, and a worker that submits another one waits until the queue has room.

Both metrics record a sample only when something ends:

- A stage is timed when it ends. A `write_wal` stage that has not ended adds nothing to the average yet, and other workers can still report fast stages. The query above does not show workers.
- In `durable` mode, the `write_wal` stage starts when the worker submits a request batch to the WAL and ends when the worker starts to apply it. If the worker is busy when the WAL acknowledges the batch, the stage also includes the wait for the worker. To see the WAL wait alone, check `greptime_logstore_object_store_wal_append_ack_seconds`.
- `greptime_mito_request_wait_time` records the wait of a request when the worker takes it. For each `worker`, it shows a stall only after the worker resumes.

If writes wait now, check whether uploads complete, as described in step 3 and in [Alert rules](#alert-rules).

If the other stages take most of the measured time, check other causes, such as memtables, flushes and write stalls. `greptime_mito_write_stall_total` counts stalled write requests. This page does not cover those causes.

Averages can hide single slow writes. To check for long WAL waits in the affected period, check `greptime_logstore_object_store_wal_append_ack_seconds` in `durable` mode or `greptime_logstore_object_store_wal_stalled_append_seconds` in `enqueued` mode, over a range whose scrapes span the end of the WAL wait, which can come after the client timeout.

### 2. Check the acknowledgment wait in `durable` mode

In `durable` mode, a region worker submits a request batch to the WAL and handles the next one without waiting for the acknowledgment. After the WAL acknowledges a request batch, the worker applies it to the memtables, in the order it submitted the batches. Only then do the writes in the batch succeed. A request batch merges up to `worker_request_batch_size` requests that wait for the worker, 64 by default. An acknowledgment waits for three things:

- **The next seal.** The WAL seals its open batch into an object every `flush_interval`, `100ms` by default. It seals the batch earlier when the batch reaches `max_batch_bytes`.
- **Every earlier object.** The WAL acknowledges objects in order, so a slow upload also delays the objects after it.
- **One upload.** The WAL uploads the object and waits until the object store confirms it.

`greptime_logstore_object_store_wal_append_ack_seconds` shows this wait. While the WAL holds writes back, it also includes the time before the WAL takes the request batch.

If only a few clients write and each sends one small request at a time, this wait can limit throughput, not the bandwidth of the object store, because each client waits for a response before it sends its next request. To let each wait cover more rows, send more concurrent requests or more rows in each request.

When the writes in the open batch of one Datanode reach `max_batch_bytes`, the WAL seals the batch without waiting for the timer. The Frontend splits each request by region, so this depends on how much data reaches each Datanode. For such writes, check object sizes and upload times in step 3.

For how the two modes differ, see [Durability modes](/user-guide/deployments-administration/wal/object-store-wal.md#durability-modes).

### 3. Check whether uploads keep up

Two signs show that uploads do not keep up. `greptime_logstore_object_store_wal_seal_to_durable_seconds` is high, and once the WAL holds writes back, `greptime_logstore_object_store_wal_stalled_appends_total` increases. If uploads stop completely, both can stay flat. In that case, check for clients whose writes wait and for a flat `greptime_logstore_object_store_wal_created_objects_total`, as described in [Alert rules](#alert-rules).

A Datanode uploads at most 4 objects at a time, and you cannot change this limit. When sealed batches pile up, `greptime_logstore_object_store_wal_sealed_batches` rises. Sealed batches have a fixed limit, separate from the 4 upload slots. Near that limit, the WAL holds new writes back in both modes, and `stalled_appends_total` counts these writes.

Compare `create_seconds` with `seal_to_durable_seconds` first, then check the metrics for each case:

- **Uploads take long.** `greptime_logstore_object_store_wal_create_seconds` is high, so each upload holds its slot for longer. The cause can be the object store, the network or large objects. Check the following:
  - The latency of the object store.
  - The object sizes, described below.
  - The `Retry after` warnings. `create_seconds` includes the retries of the object store client, and each retry logs a warning that names the operation and the path. Warnings for writes under `<prefix>/datanodes/<node_id>/epochs/<generation>/objects/` belong to the uploads of this Datanode. A read under that path can belong to an upload or to a recovery, so it proves nothing.
  - The errors described in step 4.
- **All upload slots may be busy.** `create_seconds` is normal, but `seal_to_durable_seconds` is well above it. The two histograms sample different things, so this gap alone proves nothing. Besides the wait for a slot, the gap can have two other causes:
  - In `enqueued` mode, failed creates and the delay before the WAL repeats them. Each failed create increases `create_failures_total`.
  - Waits while the Datanode has no lease. `greptime_logstore_object_store_wal_io_permission_unavailable` is 1 while the lease is missing.

  The slots are a likely cause when all of the following are true:
  - `greptime_logstore_object_store_wal_creates_in_flight` stays at 4.
  - `sealed_batches` keeps rising.
  - No failures occur.
  - The Datanode holds its lease.

  Objects may then be sealed faster than 4 uploads at a time can store them. Check that `created_objects_total` keeps increasing in the same period. A slow earlier upload can also explain the backlog, see the list below.

To read the trend of `sealed_batches`:

- The WAL indexes batches in order. One unfinished earlier upload keeps later batches in `sealed_batches` even after their uploads complete. Each batch sealed meanwhile raises `sealed_batches`. Check `created_objects_total` to see whether uploads complete.
- If `sealed_batches` falls steadily, a backlog is draining.
- If `sealed_batches` stays flat, check whether `created_objects_total` increases and whether `stalled_appends_total` rises.

`create_seconds` does not show all the time that uploads hold a slot:

- An attempt that is still in flight. `create_seconds` records an attempt only when it returns.
- In `enqueued` mode, the delay before the WAL repeats a failed attempt. The failed attempt has a sample in `create_seconds`, but the delay does not. Each failed attempt increases `greptime_logstore_object_store_wal_create_failures_total`.

`greptime_logstore_object_store_wal_object_bytes` hints at why the WAL seals batches:

- If most objects are at or above `max_batch_bytes`, the WAL likely seals batches on size. Larger objects can take longer to upload. When object sizes rise, also check `create_seconds` and the network bandwidth between the Datanode and the object store.
- If most objects are much smaller, the WAL likely seals batches on the timer.

In `enqueued` mode, `greptime_logstore_object_store_wal_unpersisted_bytes` shows the backlog that the WAL compares with `max_unpersisted_bytes`. See [`enqueued` writes stall or fail](#enqueued-writes-stall-or-fail).

### 4. Check for errors and throttling

The object store client of the Datanode retries temporary errors, such as throttling, before the WAL sees them. Each retry logs a warning that starts with `Retry after`, followed by the error. These warnings cover all object store requests, not only the WAL. Throttling therefore first shows up as slower uploads, and `create_seconds` includes these retries.

`greptime_logstore_object_store_wal_create_failures_total` increases only when the client gives up. In `durable` mode, the writes that wait for that object then fail. The writes that wait for later objects that are not acknowledged yet fail too. For what to check and do, see [Object store errors or throttling](#object-store-errors-or-throttling).

### 5. Check slow restarts, migrations or failovers

- **Restarts.** At startup, the WAL lists every WAL object of this Datanode and reads only the header, trailer and footer of each to rebuild the WAL index. `greptime_logstore_object_store_wal_recovery_seconds` times a successful recovery. Each region then reads its own writes from the WAL when it opens, and `greptime_logstore_object_store_wal_read_seconds` times these reads.
- **Migrations and failovers.** The new Datanode replays the WAL tail of a data region in the background and writes it to SST files.
  - `greptime_mito_tail_replay_elapsed` times these SST writes, by `type`. `greptime_mito_tail_replay_bytes_total` and `greptime_mito_tail_replay_file_total` count the bytes and files written by tail replays.
  - `read_seconds` does not include the read of the tail from the WAL of the previous Datanode.
  - Metadata regions of the metric engine have no background replay, see [How it works](/enterprise/deployments-administration/object-store-wal.md#how-it-works).
  - A data region accepts writes as soon as the move completes, so the replay delays reads, not writes. For a delay before writes resume, see [During a failover](#during-a-failover).
- **A growing WAL.** If `greptime_logstore_object_store_wal_indexed_objects` keeps growing while `greptime_logstore_object_store_wal_deleted_objects_total` stays the same, the WAL is not reclaimed, and each restart has more to read. Possible causes include:
  - A region does not flush. See [Garbage collection](/user-guide/deployments-administration/wal/object-store-wal.md#garbage-collection).
  - A replay of a tail from this WAL keeps failing on another Datanode. See [A tail replay keeps failing](#a-tail-replay-keeps-failing).

The `opendal_*` metrics have no path label. If the WAL shares its storage with table data, you cannot tell its requests apart from those of the table data there, see [Metrics](#metrics).
