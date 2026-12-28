---
keywords: [告警, Prometheus 告警规则, PromQL, 监控, Alertmanager, GreptimeDB 指标]
description: 适用于开源版 GreptimeDB 单机版和集群的 Prometheus 告警规则，包括阈值、含义和每条告警的首要检查项。
---

# 告警规则

本文提供 GreptimeDB 单机版和集群的 Prometheus 告警规则，覆盖可用性、写入链路、请求、资源和后台任务，并列出每条告警的含义和首要检查项。

## 准备工作

Prometheus 需要采集每个 GreptimeDB 进程 HTTP 端口（默认 `4000`）上的 `/metrics`，包括单机版实例，或集群中的所有 Metasrv、Datanode、Frontend 和 Flownode Pod。采集方法参见[单机版监控](./standalone-monitoring.md)或[使用 Prometheus 监控 GreptimeDB 集群](./monitor-cluster-with-prometheus.md)。

规则通过 `job=~"greptimedb.*"` 选择采集任务。使用 Helm Chart 的 `prometheusMonitor` 时，任务名为 `<namespace>/<cluster>-<component>`，例如 `greptimedb/mycluster-datanode`。如果命名空间或任务名不以 `greptimedb` 开头，请修改选择器。如果一个 Prometheus 监控多个集群，还需要在选择器和每个 `by` 子句中加入 `namespace` 或集群标签。

## 规则

将以下内容保存为 `greptimedb-alerts.yml`：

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

计数器出现之前，对应的规则不返回数据，因此从未发生过相关事件的组件不会触发告警。`increase()` 对计数器的第一个值返回 0，所以失败类规则还会匹配在时间窗口内首次出现的计数器。`process_*` 指标仅在 Linux 上提供。

## 加载规则

### Prometheus 配置文件

校验文件，将其加入 `rule_files`，然后重新加载 Prometheus：

```bash
promtool check rules greptimedb-alerts.yml
```

```yaml
rule_files:
  - greptimedb-alerts.yml
```

### Prometheus Operator

将文件内容放入 `PrometheusRule` 资源的 `spec` 中。标签需要与 Prometheus 实例的 `ruleSelector` 匹配：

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
    # 在此处粘贴 greptimedb-alerts.yml 中的 groups
```

也可以在 `greptimedb-cluster` Helm Chart 中设置 `prometheusRule.enabled` 和 `prometheusRule.rules`。`prometheusRule.rules` 是规则列表，不包含 `groups` 这一层。

## 可用性

| 告警 | 阈值 | 含义 | 首要检查项 |
| --- | --- | --- | --- |
| `GreptimeDBInstanceDown` | 采集失败持续 2 分钟 | 进程已停止，或 HTTP 端口无法访问 | Pod 状态和事件、退出前的最后几行日志、节点状态 |
| `GreptimeDBInstanceRestarting` | 15 分钟内重启超过 2 次 | 进程启动后反复退出 | 退出原因（`OOMKilled`、探针失败、启动错误），[启动错误](/user-guide/deployments-administration/troubleshooting.md#datanode-无法启动) |
| `GreptimeDBMetasrvNoHeartbeats` | 3 分钟内没有处理任何心跳 | 没有 Metasrv 担任 leader，Region 租约到期后写入会停止，Frontend 缓存的元数据过期后查询会失败 | Metasrv 日志中的选举错误、[元数据存储](/user-guide/deployments-administration/troubleshooting.md#元数据存储无法访问) |
| `GreptimeDBDatanodeHeartbeatLost` | Datanode 在 3 分钟内没有发送心跳 | Datanode 无法连接 Metasrv leader，其上的 Region 停止接受请求；启用 Region failover 时会迁移到其他 Datanode | Metasrv 状态、Datanode 到 Metasrv `3002` 端口的网络 |
| `GreptimeDBRegionOpenFailed` | 10 分钟内出现失败 | Datanode 无法打开 Region | Datanode 错误日志、对象存储和 Kafka 状态、[Region 错误](/user-guide/deployments-administration/troubleshooting.md#region-错误) |

## 写入链路

| 告警 | 阈值 | 含义 | 首要检查项 |
| --- | --- | --- | --- |
| `GreptimeDBWriteRejected` | 5 分钟内反复出现拒绝，单次拒绝不触发 | 写缓冲区达到 `global_write_buffer_reject_size`，客户端收到错误 | flush 失败、对象存储延迟、Datanode 内存、[写入错误](/user-guide/deployments-administration/troubleshooting.md#写入变慢阻塞或被拒绝) |
| `GreptimeDBWriteStalled` | 持续 5 分钟存在阻塞的请求 | flush 跟不上写入，写入正在等待 | 同上。阻塞持续下去会导致写入被拒绝 |
| `GreptimeDBFlushFailed` | 10 分钟内出现失败 | memtable 无法写入存储，数据仍保留在 WAL 和内存中 | Datanode 日志中的存储错误、bucket 权限、磁盘剩余空间 |
| `GreptimeDBCompactionFailed` | 1 小时内出现失败 | 小文件不断累积，查询需要读取更多文件 | Datanode 错误日志、磁盘剩余空间、内存 |
| `GreptimeDBPendingRowsDropped` | 5 分钟内有行被丢弃 | 批量 flush 失败后，Prometheus Remote Write 的数据被丢弃。适用于启用了[服务端写入批量处理](/user-guide/deployments-administration/performance-tuning/write-batching.md)的部署 | Frontend 错误日志、Datanode 可用性 |
| `GreptimeDBIngestionStopped` | 15 分钟没有写入，而一小时前有写入 | 客户端停止写入，或无法连接 GreptimeDB | 采集端或客户端日志、负载均衡器、鉴权失败 |

## 请求

| 告警 | 阈值 | 含义 | 首要检查项 |
| --- | --- | --- | --- |
| `GreptimeDBHTTPServerErrors` | 超过 5% 的请求返回 5xx，持续 5 分钟 | 请求在服务端失败 | Frontend 错误日志，以及 Datanode 和 Metasrv 的告警 |
| `GreptimeDBHTTPLatencyHigh` | P99 超过 5 秒，持续 10 分钟 | 某个路径响应变慢。请按服务目标设置阈值 | [慢查询](/user-guide/deployments-administration/monitoring/slow-query.md)、CPU 使用率、缓存命中率、对象存储延迟 |
| `GreptimeDBAuthFailures` | 每秒失败超过 1 次，持续 5 分钟 | 客户端凭证错误，或有人在尝试猜测密码 | `code` 标签（`UserNotFound`、`UserPasswordMismatch`、`AuthHeaderNotFound`）、近期轮换的凭证、客户端地址 |

## 资源

| 告警 | 阈值 | 含义 | 首要检查项 |
| --- | --- | --- | --- |
| `GreptimeDBMemoryHigh` | 常驻内存超过限制的 85%，持续 10 分钟 | 进程可能很快被内核终止 | 写缓冲区大小、大查询、缓存大小、[内存占用](/user-guide/deployments-administration/troubleshooting.md#内存占用高或进程被-oomkilled) |
| `GreptimeDBQueryMemoryRejected` | 5 分钟内反复出现拒绝，单次拒绝不触发 | 查询超出 `query.memory_pool_size` 或 `scan_memory_limit` | [慢查询](/user-guide/deployments-administration/monitoring/slow-query.md)中时间范围较大的语句，以及这两项限制 |
| `GreptimeDBRequestMemoryRejected` | 5 分钟内反复出现拒绝，单次拒绝不触发 | 正在处理的请求超出服务端的请求内存限制 | 客户端的批次大小和并发、`max_in_flight_write_bytes` |
| `GreptimeDBObjectStorageErrors` | 出现 `NotFound` 以外的错误，持续 10 分钟 | 对象存储调用失败 | `operation` 和 `error` 标签、云厂商服务状态、凭证、限流 |

## 后台任务

| 告警 | 阈值 | 含义 | 首要检查项 |
| --- | --- | --- | --- |
| `GreptimeDBRegionMigrationFailed` | 15 分钟内出现失败 | Region 迁移或 failover 没有完成 | Metasrv 错误日志、[`region_peers`](/reference/sql/information-schema/region-peers.md)、Datanode 容量 |
| `GreptimeDBFlowErrors` | 持续 10 分钟出现错误 | Flow 执行失败，sink 表没有更新 | Flownode 错误日志、Flow 的源表和 sink 表 |

## 验证通知链路

降低某条规则的阈值使其触发，例如将 `GreptimeDBMemoryHigh` 改为 `> 0.01` 并去掉 `for`，重新加载规则，确认能够收到通知，然后恢复原来的阈值。

展示同一批指标历史趋势的大盘参见[集群监控部署](./cluster-monitoring-deployment.md)，重要日志参见[关键日志](./key-logs.md)。
