---
keywords: [alerting, Prometheus alert rules, PromQL, monitoring, Alertmanager, GreptimeDB metrics]
description: Prometheus alert rules for open-source GreptimeDB standalone and cluster deployments, with thresholds, meaning, and the first checks for each alert.
---

# Alert Rules

This page provides Prometheus alert rules for GreptimeDB standalone instances and clusters. The rules cover availability, the write path, requests, resources, and background jobs. For each alert, the tables list what it means and what to check first.

## Before you begin

Prometheus must scrape the `/metrics` endpoint on the HTTP port (default `4000`) of every GreptimeDB process: the standalone instance, or all Metasrv, Datanode, Frontend, and Flownode Pods. To collect the metrics, see [Standalone Monitoring](./standalone-monitoring.md) or [Prometheus-Monitoring GreptimeDB Cluster](./monitor-cluster-with-prometheus.md).

The rules select scrape jobs with `job=~"greptimedb.*"`. With `prometheusMonitor` in the Helm chart, the job name is `<namespace>/<cluster>-<component>`, for example `greptimedb/mycluster-datanode`. If your namespace or job name does not start with `greptimedb`, change the selector. If one Prometheus monitors several clusters, also add a `namespace` or cluster label to the selectors and to each `by` clause.

## Rules

Save the following content as `greptimedb-alerts.yml`:

```yaml
groups:
  - name: greptimedb-availability
    rules:
      - alert: GreptimeDBInstanceDown
        expr: up{job=~"greptimedb.*"} == 0
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "Prometheus cannot scrape {{ $labels.instance }}"
      - alert: GreptimeDBInstanceRestarting
        expr: changes(process_start_time_seconds{job=~"greptimedb.*"}[15m]) > 2
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }} restarted more than twice in 15 minutes"
      - alert: GreptimeDBMetasrvNoHeartbeats
        expr: |
          sum(rate(greptime_meta_heartbeat_rate[2m])) == 0
          or (absent(greptime_meta_heartbeat_rate) and on () count(greptime_datanode_heartbeat_send_count))
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: "No Metasrv is processing heartbeats"
      - alert: GreptimeDBDatanodeHeartbeatLost
        expr: rate(greptime_datanode_heartbeat_send_count[2m]) == 0
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: "{{ $labels.instance }} sends no heartbeats to Metasrv"
      - alert: GreptimeDBRegionOpenFailed
        expr: |
          sum by (instance, status_code) (increase(greptime_datanode_region_open_failures_total[10m])) > 0
          or sum by (instance, status_code) (greptime_datanode_region_open_failures_total unless greptime_datanode_region_open_failures_total offset 10m) > 0
        labels:
          severity: critical
        annotations:
          summary: "{{ $labels.instance }} failed to open regions, code {{ $labels.status_code }}"

  - name: greptimedb-write-path
    rules:
      - alert: GreptimeDBWriteRejected
        expr: sum by (instance) (rate(greptime_mito_write_reject_total[5m])) > 0
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "{{ $labels.instance }} rejects writes because its write buffer is full"
      - alert: GreptimeDBWriteStalled
        expr: sum by (instance) (greptime_mito_write_stalling_count) > 0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }} has stalled write requests"
      - alert: GreptimeDBFlushFailed
        expr: |
          sum by (instance) (increase(greptime_mito_flush_failure_total[10m])) > 0
          or sum by (instance) (greptime_mito_flush_failure_total unless greptime_mito_flush_failure_total offset 10m) > 0
        labels:
          severity: critical
        annotations:
          summary: "{{ $labels.instance }} failed to flush memtables to storage"
      - alert: GreptimeDBCompactionFailed
        expr: |
          sum by (instance) (increase(greptime_mito_compaction_failure_total[1h])) > 0
          or sum by (instance) (greptime_mito_compaction_failure_total unless greptime_mito_compaction_failure_total offset 1h) > 0
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }} has failed compactions"
      - alert: GreptimeDBPendingRowsDropped
        expr: |
          sum by (instance) (increase(greptime_pending_rows_flush_dropped_rows[5m])) > 0
          or sum by (instance) (greptime_pending_rows_flush_dropped_rows unless greptime_pending_rows_flush_dropped_rows offset 5m) > 0
        labels:
          severity: critical
        annotations:
          summary: "{{ $labels.instance }} dropped rows from Prometheus Remote Write"
      - alert: GreptimeDBIngestionStopped
        expr: |
          sum(rate(greptime_table_operator_ingest_rows[10m])) == 0
          and sum(rate(greptime_table_operator_ingest_rows[10m] offset 1h)) > 0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "GreptimeDB received rows one hour ago and receives none now"

  - name: greptimedb-requests
    rules:
      - alert: GreptimeDBHTTPServerErrors
        expr: |
          sum by (instance) (rate(greptime_servers_http_requests_elapsed_count{code=~"5.."}[5m]))
          / sum by (instance) (rate(greptime_servers_http_requests_elapsed_count[5m])) > 0.05
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "More than 5% of HTTP requests on {{ $labels.instance }} return 5xx"
      - alert: GreptimeDBHTTPLatencyHigh
        expr: |
          histogram_quantile(0.99,
            sum by (instance, path, le) (rate(greptime_servers_http_requests_elapsed_bucket[5m]))
          ) > 5
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "P99 latency of {{ $labels.path }} on {{ $labels.instance }} is above 5 seconds"
      - alert: GreptimeDBAuthFailures
        expr: sum by (instance, code) (rate(greptime_servers_auth_failure_count[5m])) > 1
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }} rejects more than 1 login per second, code {{ $labels.code }}"

  - name: greptimedb-resources
    rules:
      - alert: GreptimeDBMemoryHigh
        expr: |
          process_resident_memory_bytes
          / ignoring (app) greptime_memory_limit_in_bytes > 0.85
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }} uses more than 85% of its memory limit"
      - alert: GreptimeDBQueryMemoryRejected
        expr: |
          sum by (instance) (rate(greptime_query_memory_pool_rejected_total[5m])) > 0
          or sum by (instance) (rate(greptime_mito_scan_requests_rejected_total[5m])) > 0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }} rejects queries because of memory limits"
      - alert: GreptimeDBRequestMemoryRejected
        expr: sum by (instance, reason) (rate(greptime_servers_request_memory_rejected_total[5m])) > 0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }} rejects requests because of the request memory limit"
      - alert: GreptimeDBObjectStorageErrors
        expr: |
          sum by (instance, scheme, operation, error)
            (rate(opendal_operation_errors_total{error!="NotFound"}[5m])) > 0
        for: 10m
        labels:
          severity: critical
        annotations:
          summary: "{{ $labels.instance }}: {{ $labels.scheme }} {{ $labels.operation }} fails with {{ $labels.error }}"

  - name: greptimedb-background
    rules:
      - alert: GreptimeDBRegionMigrationFailed
        expr: |
          sum(increase(greptime_meta_region_migration_fail[15m])) > 0
          or sum(greptime_meta_region_migration_fail unless greptime_meta_region_migration_fail offset 15m) > 0
        labels:
          severity: warning
        annotations:
          summary: "Region migration or failover procedures failed"
      - alert: GreptimeDBFlowErrors
        expr: sum by (instance, flow_id) (rate(greptime_flow_batching_error_count[5m])) > 0
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "Flow {{ $labels.flow_id }} on {{ $labels.instance }} fails repeatedly"
```

Rules for counters return no series until the counter exists, so a component that has never recorded an event does not trigger an alert. The failure rules also match a counter that first appears within the window, because `increase()` returns 0 for its first value. The `process_*` metrics are available on Linux.

## Load the rules

### Prometheus configuration file

Validate the file, add it to `rule_files`, and reload Prometheus:

```bash
promtool check rules greptimedb-alerts.yml
```

```yaml
rule_files:
  - greptimedb-alerts.yml
```

### Prometheus Operator

Put the content of the file under `spec` of a `PrometheusRule` resource. The labels must match the `ruleSelector` of your Prometheus instance:

```yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: greptimedb-alerts
  namespace: greptimedb
  labels:
    release: prometheus
spec:
  groups:
    # Paste the groups from greptimedb-alerts.yml here
```

You can also set `prometheusRule.enabled` and `prometheusRule.rules` in the values of the `greptimedb-cluster` Helm chart. `prometheusRule.rules` takes a flat list of rules without the `groups` level.

## Availability

| Alert | Threshold | Meaning | First checks |
| --- | --- | --- | --- |
| `GreptimeDBInstanceDown` | Scrape fails for 2 minutes | The process is down or its HTTP port is unreachable | Pod status and events, the last log lines before the exit, node status |
| `GreptimeDBInstanceRestarting` | More than 2 restarts in 15 minutes | The process exits repeatedly after it starts | Exit reason (`OOMKilled`, probe failure, startup error), [startup errors](/user-guide/deployments-administration/troubleshooting.md#datanode-does-not-start) |
| `GreptimeDBMetasrvNoHeartbeats` | No heartbeat processed for 3 minutes | No Metasrv acts as the leader. Writes stop when the Region leases expire, and queries fail once the metadata cached on Frontends expires | Metasrv logs for election errors, [metadata storage](/user-guide/deployments-administration/troubleshooting.md#metadata-storage-is-unreachable) |
| `GreptimeDBDatanodeHeartbeatLost` | A Datanode sends no heartbeat for 3 minutes | The Datanode cannot reach the Metasrv leader. Its Regions stop accepting requests, or move to other Datanodes when Region failover is enabled | Metasrv status, network between the Datanode and Metasrv port `3002` |
| `GreptimeDBRegionOpenFailed` | Any failure in 10 minutes | A Datanode cannot open a Region | Datanode error logs, object storage and Kafka status, [Region errors](/user-guide/deployments-administration/troubleshooting.md#region-errors) |

## Write path

| Alert | Threshold | Meaning | First checks |
| --- | --- | --- | --- |
| `GreptimeDBWriteRejected` | Repeated rejections over 5 minutes. A single rejection does not fire | The write buffer reached `global_write_buffer_reject_size`, and clients receive errors | Flush failures, object storage latency, Datanode memory, [write errors](/user-guide/deployments-administration/troubleshooting.md#writes-are-slow-stalled-or-rejected) |
| `GreptimeDBWriteStalled` | Stalled requests for 5 minutes | Flush cannot keep up with ingestion, and writes wait | Same as above. Continued stalls lead to rejections |
| `GreptimeDBFlushFailed` | Any failure in 10 minutes | Memtables cannot be written to storage. The data remains in the WAL and in memory | Datanode error logs for the storage error, bucket permissions, free disk space |
| `GreptimeDBCompactionFailed` | Any failure in 1 hour | Small files accumulate, and queries read more files | Datanode error logs, free disk space, memory |
| `GreptimeDBPendingRowsDropped` | Any row in 5 minutes | Prometheus Remote Write rows were dropped after a failed batch flush. Applies when [write batching](/user-guide/deployments-administration/performance-tuning/write-batching.md) is enabled | Frontend error logs, Datanode availability |
| `GreptimeDBIngestionStopped` | No rows for 15 minutes, with rows one hour before | Clients stopped writing or cannot reach GreptimeDB | Collector or client logs, load balancer, authentication failures |

## Requests

| Alert | Threshold | Meaning | First checks |
| --- | --- | --- | --- |
| `GreptimeDBHTTPServerErrors` | More than 5% of requests return 5xx for 5 minutes | Requests fail on the server side | Frontend error logs, then Datanode and Metasrv alerts |
| `GreptimeDBHTTPLatencyHigh` | P99 above 5 seconds for 10 minutes | A path responds slowly. Set the threshold to your service objective | [Slow queries](/user-guide/deployments-administration/monitoring/slow-query.md), CPU usage, cache hit ratio, object storage latency |
| `GreptimeDBAuthFailures` | More than 1 failure per second for 5 minutes | A client uses wrong credentials, or someone is guessing passwords | The `code` label (`UserNotFound`, `UserPasswordMismatch`, `AuthHeaderNotFound`), recently rotated credentials, client addresses |

## Resources

| Alert | Threshold | Meaning | First checks |
| --- | --- | --- | --- |
| `GreptimeDBMemoryHigh` | Resident memory above 85% of the limit for 10 minutes | The process is close to being killed by the kernel | Write buffer size, large queries, cache sizes, [memory usage](/user-guide/deployments-administration/troubleshooting.md#memory-usage-is-high-or-the-process-is-oomkilled) |
| `GreptimeDBQueryMemoryRejected` | Repeated rejections over 5 minutes. A single rejection does not fire | Queries exceed `query.memory_pool_size` or `scan_memory_limit` | [Slow queries](/user-guide/deployments-administration/monitoring/slow-query.md) with wide time ranges, then the two limits |
| `GreptimeDBRequestMemoryRejected` | Repeated rejections over 5 minutes. A single rejection does not fire | In-flight requests exceed the request memory limit of the server | Client batch size and concurrency, `max_in_flight_write_bytes` |
| `GreptimeDBObjectStorageErrors` | Any error other than `NotFound` for 10 minutes | Calls to object storage fail | The `operation` and `error` labels, provider status, credentials, rate limits |

## Background jobs

| Alert | Threshold | Meaning | First checks |
| --- | --- | --- | --- |
| `GreptimeDBRegionMigrationFailed` | Any failure in 15 minutes | A Region migration or failover did not complete | Metasrv error logs, [`region_peers`](/reference/sql/information-schema/region-peers.md), Datanode capacity |
| `GreptimeDBFlowErrors` | Any error for 10 minutes | A Flow fails, and its sink table is not updated | Flownode error logs, the source and sink tables of the Flow |

## Test the notification path

Lower the threshold of one rule so that it fires, for example `GreptimeDBMemoryHigh` with `> 0.01` and without `for`, reload the rules, and check that the notification arrives. Then restore the threshold.

For the dashboards that show the same metrics over time, see [Cluster Monitoring Deployment](./cluster-monitoring-deployment.md). For important log messages, see [Key Logs](./key-logs.md).
