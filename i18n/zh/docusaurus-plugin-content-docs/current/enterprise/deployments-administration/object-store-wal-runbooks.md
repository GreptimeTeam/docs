---
keywords: [企业版, 集群, 对象存储 WAL, 告警, Prometheus, 处理手册, Region Failover, 预览]
description: GreptimeDB 企业版集群对象存储 WAL 的监控指标、Prometheus 告警规则示例和故障处理手册，以及故障切换期间客户端会看到的情况。
---

# 对象存储 WAL 的告警与处理手册

:::warning 预览功能

集群模式的对象存储 WAL 是 GreptimeDB 企业版的预览功能。请先阅读[集群模式的对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md)，本文沿用其中的术语和部署要求。

:::

本文列出需要关注的指标、告警规则示例、故障切换期间客户端会看到的情况、告警触发后的处理方法，以及如何查明写入变慢的原因。下列指标都由 Datanode 的 `/metrics` 接口导出。

## 指标

| 指标 | 类型 | 含义 |
| --- | --- | --- |
| `greptime_logstore_object_store_wal_poisoned_total` | Counter | WAL 遇到了无法恢复的错误，在 Datanode 重启之前拒绝所有需要该 WAL 的写入。 |
| `greptime_mito_tail_replay_failure_total` | Counter | WAL 尾部回放失败的次数。回放失败后会退避重试，退避时间最长 30 秒，但两次尝试的间隔可能更长，例如对象存储较慢或者回放名额已满时。回放持续失败时，该指标会持续增长。 |
| `greptime_logstore_object_store_wal_create_failures_total` | Counter | 创建 WAL 对象时对象存储没有确认的次数，同一个对象可能失败多次。`durable` 模式下，等待该对象的写入会失败；`enqueued` 模式下会重新上传。 |
| `greptime_logstore_object_store_wal_create_conflicts_total` | Counter | 上传 WAL 对象时，发现同一路径下已有内容不同的对象的次数。参见 [WAL 进入不可恢复状态](#wal-进入不可恢复状态)。 |
| `greptime_logstore_object_store_wal_failing` | Gauge | 仅用于 `enqueued` 模式。对象存储以重试无法解决的错误（例如拒绝访问）拒绝上传时为 1，期间需要该 WAL 的新写入会被拒绝。 |
| `greptime_logstore_object_store_wal_rejected_appends_total` | Counter | `failing` 为 1 期间被拒绝的 WAL 追加、交接和永久释放的次数。 |
| `greptime_logstore_object_store_wal_stalled_appends_total` | Counter | 因上传跟不上而被暂缓的写入数。`enqueued` 模式下，还包括因积压达到 `max_unpersisted_bytes` 或 `max_unpersisted_age` 而被暂缓的写入。 |
| `greptime_logstore_object_store_wal_stalled_append_seconds` | Histogram | 被暂缓的写入等待的时间。 |
| `greptime_logstore_object_store_wal_seal_to_durable_seconds` | Histogram | 从写入攒成一批到对象存储保存成功的时间，包括重试。 |
| `greptime_logstore_object_store_wal_append_ack_seconds` | Histogram | 仅用于 `durable` 模式。一次 WAL 追加等待确认的时间。 |
| `greptime_logstore_object_store_wal_create_seconds` | Histogram | 一次 WAL 对象条件创建从发出到得到结果的耗时，每次返回的创建都会计入，无论成功与否。包括对象存储客户端的重试及其退避时间，以及对象已存在、创建被拒绝时为确认结果而进行的读取。不包括等待上传名额的时间和再次尝试之前的延迟。WAL 打开时写入的对象会计入，启动时的条件创建检查不计入。WAL 关闭时放弃的创建不记录。 |
| `greptime_logstore_object_store_wal_creates_in_flight` | Gauge | 占用上传名额的上传数，包括等待再次尝试的上传。每个 Datanode 有 4 个上传名额，这个数是固定的。 |
| `greptime_logstore_object_store_wal_sealed_batches` | Gauge | 还没有按顺序建立索引的已封口（seal）批次数，包括正在上传的批次。WAL 用这个数与一个固定上限比较，决定是否暂缓新写入。 |
| `greptime_logstore_object_store_wal_unpersisted_bytes` | Gauge | 仅用于 `enqueued` 模式，`durable` 模式下为 0。已确认但还没有持久化并建立索引的写入字节数，包括当前打开的批次和还没有建立索引的已封口批次。已上传完成的批次在它之前的批次建立索引之前仍会计入。这就是与 `max_unpersisted_bytes` 比较的值。 |
| `greptime_logstore_object_store_wal_object_bytes` | Histogram | 每个 WAL 对象的大小。 |
| `greptime_logstore_object_store_wal_indexed_objects` | Gauge | 该 Datanode 在 WAL 索引中记录、并且还没有删除的 WAL 对象数。重启时会列出所有这些对象并读取它们的元数据。 |
| `greptime_logstore_object_store_wal_created_objects_total` | Counter | 对象存储确认过的 WAL 对象创建数，包括 WAL 打开时写入的对象和内容相同的重试。 |
| `greptime_logstore_object_store_wal_deleted_objects_total` | Counter | Datanode 因不再需要而删除的 WAL 对象数。 |
| `greptime_logstore_object_store_wal_recovery_seconds` | Histogram | 一次成功的启动恢复重建 WAL 索引所用的时间。 |
| `greptime_mito_tail_replay_elapsed` | Histogram | WAL 尾部回放写入 SST 文件的耗时，按 `type` 区分。 |
| `greptime_mito_tail_replay_bytes_total` | Counter | WAL 尾部回放写入的 SST 文件字节数。 |
| `greptime_mito_tail_replay_file_total` | Counter | WAL 尾部回放写入的 SST 文件数。 |
| `greptime_logstore_object_store_wal_read_seconds` | Histogram | 从该 Datanode 自己的 WAL 中读取一个 Region 的写入所用的时间，例如重启后打开 Region 时。不包括回放其他 Datanode 的 WAL 尾部。 |
| `greptime_logstore_object_store_wal_io_permission_unavailable` | Gauge | Datanode 没有来自 Metasrv 的有效租约时为 1，包括第一次获得租约之前。此时 WAL 不再发起新的上传或删除，已经在进行的请求可能会完成。 |
| `greptime_mito_write_stage_elapsed` | Histogram | Region worker 处理一批写入请求时各阶段的耗时，按 `stage` 区分：`prepare_ctx`、`write_wal` 和 `write_memtable`。 |
| `greptime_mito_request_wait_time` | Histogram | 请求在被 Region worker 取走之前等待的时间，按 `worker` 区分。 |
| `greptime_mito_write_stall_total` | Counter | 被 Region worker 阻塞的写入请求数，例如因为写缓冲区压力。 |
| `opendal_http_status_errors_total` | Counter | 返回 HTTP 错误状态码的对象存储请求数，包括被重试的请求。标签包括 `operation`、`status_code`、`namespace`（即 bucket 或 container）和 `root`。 |
| `opendal_operation_errors_total` | Counter | 重试之后仍然失败的对象存储操作数。`error` 标签是错误类型，例如 `RateLimited` 或 `PermissionDenied`。 |

WAL 关闭时，会从 `greptime_logstore_object_store_wal_creates_in_flight`、`greptime_logstore_object_store_wal_sealed_batches` 和 `greptime_logstore_object_store_wal_unpersisted_bytes` 中减去自己的值。WAL 进入不可恢复状态后，`sealed_batches` 和 `unpersisted_bytes` 立即降为 0，`creates_in_flight` 则随剩余上传完成而下降。集群指标仪表板中有 **Object Store WAL** 一行，参见 [Grafana 仪表板](/user-guide/deployments-administration/monitoring/monitor-cluster-with-prometheus.md#grafana-仪表板)。

`opendal_*` 指标涵盖 Datanode 的所有对象存储请求，包括表数据的请求。只有当 WAL 使用的存储不存放表数据，并且在 `scheme`、`namespace` 或 `root` 上与表数据的存储不同时，才能单独看出 WAL 的请求。

没有指标显示哪些 Region 有待回放的 WAL 尾部、某个 Region 已经等待回放多久，或者有多少读取因此被拒绝。

### 指标缺失

`greptime_logstore_object_store_wal_*` 指标在 WAL 打开时就出现在 `/metrics` 中。它们从 0 开始，其中一些会立即变化。例如，`created_objects_total` 会统计 WAL 打开时写入的对象。另一些序列要在当前 Datanode 进程中第一次发生相应事件之后才会出现。例如，`greptime_mito_tail_replay_failure_total` 在第一次 WAL 尾部回放失败时出现，`opendal_http_status_errors_total` 和 `opendal_operation_errors_total` 的每组标签在第一次出错时出现。序列一旦出现，就会保留到 Datanode 重启。问题解决之后，Counter 仍保留原来的值，`failing` 则回到 0。下面的规则考虑了这一点：

- 在同一个 Datanode 进程内，`increase(metric[5m]) > 0` 需要区间内两个样本之间有增长。重启会让 Counter 归零。`increase()` 把数值下降视为归零，并把区间内归零前后的增长加在一起，因此重启后不久触发的告警可能包含上一个进程的事件。区间内只有一个样本时，`increase()` 不返回结果；至少有两个样本并且所有样本的值都相同时，它返回 0，被 `> 0` 过滤掉。新序列第一次被采集到的值没有更早的样本，因此 `increase()` 不会计入这次采集之前发生的事件，只有之后再次增长，表达式才会成立。带 `for` 的告警要在表达式持续成立这么久之后才会触发。这类规则只适用于问题持续时会反复发生的事件。
- 对 Counter（例如 `greptime_logstore_object_store_wal_poisoned_total`）来说，`metric > 0` 从该 Counter 增长后的第一次采集起成立，一直到 Datanode 重启。对 Gauge（例如 `greptime_logstore_object_store_wal_failing`）来说，只有 Prometheus 在规则的 `for` 时长内一直看到正值，告警才会触发，告警会漏掉持续时间更短的情况。
- 不要用 `absent(metric)` 告警。首次事件之前，没有 `greptime_mito_tail_replay_failure_total` 序列或上面两个 OpenDAL 错误计数的序列是正常的，而且只有在求值时选择器找不到任何序列，`absent()` 才返回结果，结果中也没有 `instance` 标签。它无法指出是哪个 Datanode 出了问题，只要 Prometheus 已从任一采集目标采集到该序列，它就不再返回结果。

## 告警规则

下面的 Prometheus 规则只是示例，GreptimeDB 没有内置。请根据实际环境调整持续时间和严重级别。单机实例也会导出同样的 `greptime_logstore_object_store_wal_*` 指标。如果同一个 Prometheus 还采集单机实例或其他集群，请像最后一条规则那样，在每条规则中加上 Datanode job 的选择器。

```yaml
groups:
  - name: greptimedb-object-store-wal
    rules:
      # 第一次发生即触发，Datanode 重启后恢复。
      - alert: ObjectStoreWalPoisoned
        expr: greptime_logstore_object_store_wal_poisoned_total > 0
        labels:
          severity: critical
      # 回放失败后的退避时间最长 30 秒，
      # 两次尝试的间隔可能更长。
      - alert: WalTailReplayFailing
        expr: increase(greptime_mito_tail_replay_failure_total[5m]) > 0
        for: 5m
        labels:
          severity: critical
      # enqueued 模式：写入被拒绝。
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
      # 检测反复被暂缓的写入，而不是一直等待的单个写入。
      - alert: ObjectStoreWalStalled
        expr: increase(greptime_logstore_object_store_wal_stalled_appends_total[5m]) > 0
        for: 10m
        labels:
          severity: warning
      # 限流或服务不可用，表数据和 WAL 的请求都包括在内。
      # 把 <datanode job> 换成采集 Datanode 的 job。
      - alert: ObjectStoreThrottledOrUnavailable
        expr: sum by (job, instance) (increase(opendal_http_status_errors_total{job="<datanode job>", status_code=~"429|503"}[5m])) > 0
        for: 10m
        labels:
          severity: warning
```

不同的对象存储用不同的状态码表示限流。Amazon S3 限流时返回 503 和错误码 `SlowDown`，但 503 也可能表示服务不可用。请查阅所用对象存储的文档，调整 `status_code`。其他使用 OpenDAL 的应用也会导出同名指标，因此选择器要限定在 Datanode 的 job 上。`by (...)` 中要保留能标识集群的标签：如果多个集群共用一个 job，请加上它们的集群标签，例如 `sum by (cluster, job, instance)`。如果 WAL 使用单独的存储，可以在选择器中加上能把它与表数据存储区分开的标签：`scheme`、`namespace`（即 bucket 或 container）或 `root`。如果这三个标签都与表数据相同，该指标就无法单独反映 WAL。

`WalTailReplayFailing` 假定每次回放尝试在几分钟内就会失败。如果每次尝试都超过 5 分钟的区间，例如 WAL 尾部很大或对象存储很慢，告警可能不会触发。如果读取持续返回错误码 4008，即使没有告警，也请查看日志中的回放错误，并根据实际观察到的尝试时长调整区间和 `for`。

`greptime_logstore_object_store_wal_stalled_appends_total` 在写入开始等待时计数。有写入在等待时，WAL 不再接收后续写入，因此如果上传完全停止，该计数只增加一次，`ObjectStoreWalStalled` 告警可能不会触发。这时 Datanode 上需要 WAL 的写入都无法完成，`greptime_logstore_object_store_wal_created_objects_total` 不再增长，和 Datanode 空闲时一样。该计数统计对象存储确认过的条件创建，包括 WAL 打开时写入的对象和内容相同的重试，因此 Datanode 空闲时它也可能是 1。要区分上传停滞和 Datanode 空闲，请检查在没有上传成功的这段时间里，客户端是否有写入在等待或超时。`rate(greptime_mito_write_rows_total[5m])` 只能作为参考：它统计通过了 WAL 步骤的写入的行数，包括跳过 WAL 的行和之后失败的写入的行，而且它的时间范围可能包含停滞之前的写入。

## 故障切换期间

本节适用于在 Metasrv 上设置了 `enable_region_failover = true`、并且没有处于[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md#检查维护模式状态)的集群，维护模式会暂停故障切换。Datanode 发生故障时，客户端会经历两个阶段：

1. **Metasrv 移走 Region 之前**，Frontend 仍然把这些 Region 的请求发往故障的 Datanode。由于无法连接该 Datanode，这些请求会失败。在下文的测试中，读写返回错误码 1003（`Internal`，HTTP 状态码 500）。超时或被取消的请求可能返回其他错误码。
2. **Region 移走之后**，写入恢复正常。如果数据 Region 有待回放的 WAL 尾部，它的读取会失败，返回错误码 4008（HTTP 状态码 503）和 `Region <region_id> still has WAL tails to recover`，直到回放完成。Metric Engine 的元数据 Region 没有这个阶段，参见[工作方式](/enterprise/deployments-administration/object-store-wal.md#工作方式)。

在一次使用默认 `heartbeat_interval` 和故障检测配置、少量数据、用 `kill -9` 终止 Datanode 的测试中，第一阶段持续了约 14 到 16 秒，第二阶段约 2 到 3.5 秒，其中大部分时间在等待下一次租约。这只是一次测试中的观察结果，不是保证。第一阶段取决于故障检测和租约；WAL 尾部越大、对象存储读取越慢，第二阶段就可能越长。

客户端应当对读取进行带退避的重试。失败的写入可能已经部分保存，例如位于其他 Datanode 上的 Region 的那部分行。如果能确定缺少哪些行，只重发这些行，并保留原来的时间戳和值。如果重发整个写入，必须使用完全相同的行，包括时间戳和值。即便如此，对于去重的表，重发的行也可能覆盖期间写入的更新的值。对于 [Append-Only 表](/user-guide/deployments-administration/performance-tuning/design-table.md#去重和-append-only)，重发会产生重复的行。如果时间戳由服务端填充（例如来自列的默认值），重发的行可能得到不同的时间戳，成为另一行。重发之前，请先确认哪些数据已经保存。

Metasrv 成为 Leader 之后，只有在 Region 的 Leader 所在 Datanode 通过心跳上报了该 Region 之后，或者自成为 Leader 起经过 `region_failure_detector_initialization_delay`（默认 10 分钟）、它根据表路由注册所有 Region 的 Leader 之后，才能检测到该 Region 的故障。如果 Datanode 在 Metasrv 成为 Leader 时已经宕机，或者在向新 Leader 发送第一次心跳之前发生故障，它的 Region 要等这段时间过去之后才会进行故障切换。例外是新 Leader 已经为其注册了检测器的 Region，例如由它建表或迁移的 Region。

## 处理手册

### WAL 进入不可恢复状态

告警：`ObjectStoreWalPoisoned`。

- **含义**：该 Datanode 的 WAL 遇到了无法恢复的错误。在 Datanode 重启之前，所有需要该 WAL 的写入都会失败。`enqueued` 模式下，WAL 还会丢掉积压中已确认但尚未上传的写入，其中没有 flush 到 SST 文件的部分会在 Datanode 重启时丢失。Datanode 日志中的错误会说明原因。可能的原因之一是另一个进程也在向同一个 WAL 目录写入，例如两个进程使用了相同的节点 ID。
- **确认**：Datanode 日志中会记录写入失败的原因，例如 `WAL object already exists with different content`。如果 `greptime_logstore_object_store_wal_create_conflicts_total` 也有增长，很可能有其他进程写过这个目录。
- **处理**：检查所有可能以相同节点 ID 启动过其他进程的主机和 Pod。如果两个进程都还在运行，请停止对集群的写入，并在停止其中任何一个之前联系 Greptime 技术支持，因为每个进程的内存中都可能有另一个进程没有的写入。确认只有该 Datanode 在使用这个节点 ID 之后，再决定是否重启。重启会丢失该 Datanode 上既没有 flush 到 SST 文件、也不在 WAL 中的写入：`enqueued` 模式下被丢掉的积压，以及两种模式下所有跳过 WAL（`skip_wal`）写入的行。如果不能接受这些损失，请联系 Greptime 技术支持，不要重启；否则重启该 Datanode。如果 Datanode 无法启动，请联系 Greptime 技术支持。
- **不要**：删除或修改 WAL 目录中的对象，为同一个节点 ID 再启动一个进程，或者把 Datanode 切换到 Noop WAL。

### WAL 尾部回放持续失败

告警：`WalTailReplayFailing`。

- **含义**：Region 无法回放原 Datanode 写入的 WAL 尾部。该 Region 的读取会失败并返回 `still has WAL tails to recover`，Region 不执行 Compaction，原 Datanode 的 WAL 也无法完全回收。
- **确认**：在该 Region 当前 Leader 所在 Datanode 的日志中，可以找到 `Failed to replay the pending WAL tails of region <region>`。错误原因中通常会写明来源节点，例如 `Failed to read the WAL of node 1 for region ...`，以及更下层的对象存储错误，例如 `Failed to read WAL object, path: ...`。读取该 Region 的查询会失败，并返回错误码 4008。该计数没有 Region 标签，因此在判断某个 Region 的回放持续失败之前，请确认日志中同一个 Region 反复出现该错误，并且读取该 Region 仍然失败。
- **处理**：排除故障原因。常见原因有：缺少对其他 Datanode 目录的读取或列举权限，以及对象存储报错。GreptimeDB 会自动重试，只要该 Datanode 能够读取 WAL，回放就会继续，不需要重启。如果该 Datanode 使用的 bucket 或 root 与其他 Datanode 不同，请参见[配置](/enterprise/deployments-administration/object-store-wal.md#配置)，并在修改它的 WAL 位置之前联系 Greptime 技术支持，参见[已知限制](/enterprise/deployments-administration/object-store-wal.md#wal-提供者和版本)。
- **不要**：设置 `accept_missing_history = true`、删除原 Datanode 的 WAL 目录，或者在 WAL 尾部仍然可以回放、或 WAL 仍然可以恢复时（例如失败只是暂时的访问问题）执行 `ADMIN discard_pending_tails`。

如果错误原因中没有来源节点，请不要丢弃任何内容，并联系 Greptime 技术支持。如果写明了来源节点，并且表明它的 WAL 已经丢失或损坏，例如 `Source WAL prefix <prefix> on <storage> does not hold the history of region ...`，而该 WAL 无法恢复，参见下一节。

### 丢弃 WAL 尾部

这种情况没有对应的告警。是否丢弃，需要在回放失败、并确认 WAL 无法恢复之后，由人来决定。

- **会丢失什么**：只存在于被丢弃的 WAL 尾部中的所有已确认写入，即来源节点为该 Region 接受、在丢弃之前既没有 flush 也没有回放的写入。如果传入表名，会丢弃该节点在这张表所有 Region 中的 WAL 尾部，包括仍然可以回放的部分。
- **执行前**：记录 Region ID、节点 ID，以及能说明 WAL 无法读取的日志。两个 ID 必须来自同一条 `Failed to replay the pending WAL tails of region` 错误，具体方法和操作步骤参见[丢弃无法回放的 WAL 尾部](/enterprise/deployments-administration/object-store-wal.md#丢弃无法回放的-wal-尾部)。
- **执行后**：对于单个 Region，该语句返回丢弃的 WAL 尾部数量。大于 0 时，日志中会出现 `Discarded the pending WAL tails of region <region> from node <node_id>`。返回 0 表示没有匹配的尾部，什么也没有丢弃，日志中会出现 `Region <region> has no pending tails from node <node_id>`。执行一个会读取该 Region 的查询；如果仍然返回 `still has WAL tails to recover`，请查看错误中的 Region ID：查询读取的其他 Region 也会导致失败。如果是同一个 Region，在考虑再次丢弃之前，先从日志中该 Region 当前的回放错误里找到 Region 和来源节点。如果传入表名的语句返回错误，部分 Region 可能已经丢弃了它们的 WAL 尾部：在考虑再次执行之前，请按上述方法逐个检查这张表的 Region。

### 对象存储报错或限流

告警：`ObjectStoreWalCreateFailures`、`ObjectStoreThrottledOrUnavailable`，以及 `durable` 模式下的 `ObjectStoreWalStalled`。

- **含义**：对象存储拒绝请求、请求失败或被限流。`durable` 模式下，WAL 对象无法保存时，相应的写入会失败；上传变慢时，写入需要等待。回放会变慢或失败，故障切换后读取被拒绝的时间也会更长。限流还可能使 Region 短时间拒绝写入，参见[可用性](/enterprise/deployments-administration/object-store-wal.md#可用性)。
- **确认**：`opendal_http_status_errors_total` 统计返回错误状态码的 HTTP 响应，`opendal_operation_errors_total` 统计重试之后仍然失败的操作。前者按 `status_code` 和 `operation` 查看，后者按 `error` 查看。除非能用存储相关的标签把 WAL 区分开，两者都包括表数据的请求。WAL 写入失败时，Datanode 日志中会出现 `Failed to write WAL object, path: ...`，以及对象存储返回的错误，例如 `SlowDown`。如果有写入在等待，请用 `greptime_logstore_object_store_wal_seal_to_durable_seconds` 查看上传耗时。HTTP 错误的原因请从对象存储的请求日志或监控指标中查找；调整请求限额之前，请先确认确实是限流。
- **处理**：如果是拒绝访问，请修正凭证或 bucket 策略。如果是限流，请联系对象存储服务商提高 bucket 的请求限额，或者降低请求速率。定时器每个 `flush_interval` 最多为每个 Datanode 保存一个 WAL 对象，因此在负载较高时，`flush_interval` 小于默认的 `100ms` 可能使请求速率升高。修改之前，请先查看实际的请求速率。
- **不要**：为了绕过错误而切换到 Noop WAL 或其他 WAL 提供者，参见[已知限制](/enterprise/deployments-administration/object-store-wal.md#已知限制)。

### `enqueued` 模式的写入等待或失败

告警：`enqueued` 模式下的 `ObjectStoreWalStalled`、`ObjectStoreWalFailing`。

- **含义**：`enqueued` 模式下，已确认的写入在上传之前保存在内存中。如果上传跟不上，积压会达到 `max_unpersisted_bytes` 或 `max_unpersisted_age`，需要该 WAL 的新写入要等待。如果 Datanode 同时失去了 Metasrv 的租约，这些写入会立即失败，暂缓写入的计数也不会增长。如果对象存储以拒绝访问、bucket 不存在等错误拒绝上传，`failing` 为 1，需要该 WAL 的新写入会失败，返回可重试的错误（HTTP 状态码 503）。积压中既没有到达对象存储、也没有 flush 到 SST 文件的写入，会在 Datanode 崩溃时丢失；其中某个 Region 的写入，也会在该 Region 被另一个 Datanode 接管时丢失。
- **确认**：查看上传耗时，例如 `histogram_quantile(0.99, rate(greptime_logstore_object_store_wal_seal_to_durable_seconds_bucket[5m]))`。该直方图统计对象存储确认过的上传，`greptime_logstore_object_store_wal_created_objects_total` 则统计所有确认过的创建，包括 WAL 打开时写入的对象。在写入等待期间，比较同一个 Datanode 进程的该计数的相邻样本：如果没有增长，说明这两次采集之间没有上传得到确认。跨越重启时，数值不变并不能说明什么，因为该计数会重新开始。`greptime_logstore_object_store_wal_create_failures_total` 和日志可以说明上传是否在尝试并且失败。查看 `opendal_http_status_errors_total`，确认是否有错误。`failing` 为 1 时，日志中会出现 `Object store WAL cannot upload its backlog of <n> objects`，之后还会出现 `Object store WAL still cannot upload its backlog`。如果 `greptime_logstore_object_store_wal_io_permission_unavailable` 为 1，说明 Datanode 没有来自 Metasrv 的有效租约（例如还没有第一次获得租约），不再发起新的上传，已经在进行的上传可能会完成，日志中会出现 `Object store WAL I/O permission unavailable`。请检查 Datanode 与 Metasrv 之间的连接。
- **处理**：修复对象存储、凭证或与 Metasrv 的连接。写入无需重启就会恢复。从 `failing` 状态恢复时，日志中会出现 `Object store WAL is no longer failing`；其他情况下，请确认写入能够完成，并且 `greptime_logstore_object_store_wal_created_objects_total` 重新开始增长。如果上传变慢但没有报错，请检查对象存储的延迟和请求限额。
- **不要**：在无法上传时重启或停止 Datanode。停止时它会先尝试上传积压，上传失败时，其中既没有到达对象存储、也没有 flush 的写入会丢失。也不要为了消除写入等待而调大 `max_unpersisted_bytes` 或 `max_unpersisted_age`，这会让更多已确认的写入留在内存中，一旦崩溃就会丢失。

## 写入变慢

按以下步骤依次排查写入变慢的原因。逐个 Datanode 查看，并把变慢的时段与正常时段对比。

### 1. 确认 WAL 是否为瓶颈

Region worker 按请求批次处理写入请求。`greptime_mito_write_stage_elapsed` 按 `stage` 统计每个请求批次各阶段的耗时，阶段包括 `prepare_ctx`、`write_wal` 和 `write_memtable`。它的桶是从 10ms 开始的 10 的幂，用来计算分位数太粗。请改为比较各阶段的平均耗时：

```promql
sum by (job, instance, stage) (rate(greptime_mito_write_stage_elapsed_sum{job="<datanode job>"}[5m]))
  / sum by (job, instance, stage) (rate(greptime_mito_write_stage_elapsed_count{job="<datanode job>"}[5m]))
```

与告警规则一样，在 `by (...)` 中保留用于区分集群的标签。

然后查看 `greptime_mito_request_wait_time`，即请求在被 Region worker 取走之前等待的时间，按 `worker` 区分。它很高说明请求在 worker 忙碌时排队，例如 WAL 正在暂缓写入，worker 在等待它。`enqueued` 模式下，worker 会立即开始等待。`durable` 模式下，所有 worker 合计还可以有最多 16 个请求批次排队等待 WAL；队列满后，再提交请求批次的 worker 要等到队列有空位。

这两个指标都只在某件事结束时记录样本：

- 每个阶段在结束时计时。尚未结束的 `write_wal` 阶段还没有计入平均值，其他 worker 仍可能报告较快的阶段。上面的查询不区分 worker。
- `durable` 模式下，`write_wal` 阶段从 worker 把请求批次提交给 WAL 时开始，到 worker 开始把该批次写入 memtable 时结束。如果 WAL 确认该批次时 worker 正忙，这个阶段还包括等待 worker 的时间。要单独查看 WAL 的等待时间，请查看 `greptime_logstore_object_store_wal_append_ack_seconds`。
- `greptime_mito_request_wait_time` 在 worker 取走请求时记录它的等待时间。按 `worker` 查看时，要等 worker 恢复之后才能看到停顿。

如果现在有写入在等待，请检查上传是否在完成，参见第 3 步和[告警规则](#告警规则)。

如果测得的时间主要花在其他阶段，请检查其他原因，例如 memtable、flush 和写入阻塞。`greptime_mito_write_stall_total` 统计被阻塞的写入请求数。本文不涉及这些原因。

平均值可能掩盖个别较慢的写入。要检查受影响时段内是否有较长的 WAL 等待，请在 `durable` 模式下查看 `greptime_logstore_object_store_wal_append_ack_seconds`，在 `enqueued` 模式下查看 `greptime_logstore_object_store_wal_stalled_append_seconds`，所选时间范围内的采集要覆盖 WAL 等待结束的时刻，这个时刻可能在客户端超时之后。

### 2. 检查 `durable` 模式下的确认等待

`durable` 模式下，Region worker 把一个请求批次提交给 WAL 后，不等确认就处理下一个请求批次。WAL 确认一个请求批次后，worker 按提交顺序把它写入 memtable，之后该批次中的写入才会成功。一个请求批次最多合并 `worker_request_batch_size` 个正在等待该 worker 的请求，默认 64 个。一次确认要等待三件事：

- **下一次封口。** WAL 每隔 `flush_interval` 把当前打开的批次封口成一个对象，默认 `100ms`。批次达到 `max_batch_bytes` 时会提前封口。
- **所有更早的对象。** WAL 按顺序确认对象，因此一次较慢的上传也会推迟它之后的对象。
- **一次上传。** WAL 上传该对象，并等待对象存储确认。

`greptime_logstore_object_store_wal_append_ack_seconds` 显示这段等待。WAL 暂缓写入时，它还包括 WAL 接收该请求批次之前的等待时间。

如果只有少量客户端在写入，且每个客户端一次只发送一个较小的请求，限制吞吐量的可能是这段等待，而不是对象存储的带宽，因为每个客户端都要收到响应后才发送下一个请求。要让每次等待覆盖更多行，可以增加并发请求，或者让每个请求写入更多行。

当一个 Datanode 打开的批次中的写入达到 `max_batch_bytes` 时，WAL 会立即封口该批次，不等待定时器。Frontend 会按 Region 拆分每个请求，因此这取决于到达每个 Datanode 的数据量。对于这类写入，请在第 3 步中查看对象大小和上传耗时。

两种模式的区别参见[持久性模式](/user-guide/deployments-administration/wal/object-store-wal.md#持久性模式)。

### 3. 检查上传是否跟得上

有两个迹象说明上传跟不上：`greptime_logstore_object_store_wal_seal_to_durable_seconds` 很高；WAL 开始暂缓写入后，`greptime_logstore_object_store_wal_stalled_appends_total` 增长。如果上传完全停止，这两个指标可能都没有变化。此时请检查是否有客户端的写入在等待，以及 `greptime_logstore_object_store_wal_created_objects_total` 是否不再增长，参见[告警规则](#告警规则)。

一个 Datanode 同时最多上传 4 个对象，这个上限不能修改。已封口的批次堆积时，`greptime_logstore_object_store_wal_sealed_batches` 升高。已封口的批次有一个固定上限，与 4 个上传名额无关。接近这个上限时，两种模式下 WAL 都会暂缓新写入，`stalled_appends_total` 统计这些写入。

先比较 `create_seconds` 和 `seal_to_durable_seconds`，再查看每种情况对应的指标：

- **上传耗时长。** `greptime_logstore_object_store_wal_create_seconds` 很高，单次上传占用名额的时间变长。原因可能是对象存储、网络或对象较大。请检查以下几项：
  - 对象存储的延迟。
  - 下文所述的对象大小。
  - `Retry after` 警告。`create_seconds` 包含对象存储客户端的重试，每次重试都会记录一条写明操作和路径的警告。针对 `<prefix>/datanodes/<node_id>/epochs/<generation>/objects/` 下写入的警告属于该 Datanode 的上传。该路径下的读取可能属于上传，也可能属于恢复，不能作为依据。
  - 第 4 步所述的报错。
- **上传名额可能全部占满。** `create_seconds` 正常，但 `seal_to_durable_seconds` 明显高于它。这两个直方图采样的对象不同，仅凭这个差距不能说明问题。除了等待名额，差距还可能有两个原因：
  - `enqueued` 模式下，失败的创建及 WAL 再次尝试之前的延迟。每次创建失败都会使 `create_failures_total` 增长。
  - Datanode 没有租约期间的等待。没有租约期间，`greptime_logstore_object_store_wal_io_permission_unavailable` 为 1。

  以下条件都成立时，名额很可能就是原因：
  - `greptime_logstore_object_store_wal_creates_in_flight` 一直是 4。
  - `sealed_batches` 持续升高。
  - 没有失败。
  - Datanode 持有租约。

  此时对象封口的速度可能超过了同时 4 个上传能够保存的速度。请确认同一时段内 `created_objects_total` 在持续增长。较早的一次上传如果很慢，也可能造成积压，参见下面的列表。

`sealed_batches` 的走势这样看：

- WAL 按顺序为批次建立索引。一个尚未完成的较早上传会让后面的批次即使已上传完成也留在 `sealed_batches` 中。这期间每封口一个批次，`sealed_batches` 就会升高。查看 `created_objects_total` 可以确认上传是否在完成。
- 如果 `sealed_batches` 持续下降，说明积压正在消化。
- 如果 `sealed_batches` 持平，请检查 `created_objects_total` 是否在增长，以及 `stalled_appends_total` 是否升高。

上传名额被占用的时间并不都体现在 `create_seconds` 中：

- 仍在进行的尝试。`create_seconds` 只在尝试返回时记录。
- `enqueued` 模式下，WAL 再次尝试失败的上传之前的延迟。失败的那次尝试在 `create_seconds` 中有样本，这段延迟则没有。每次失败的尝试都会使 `greptime_logstore_object_store_wal_create_failures_total` 增长。

`greptime_logstore_object_store_wal_object_bytes` 可以提示 WAL 因何封口：

- 如果大多数对象达到或超过 `max_batch_bytes`，WAL 很可能按大小封口。较大的对象上传可能更慢。对象变大时，还要检查 `create_seconds` 以及 Datanode 与对象存储之间的网络带宽。
- 如果大多数对象小得多，WAL 很可能按定时器封口。

`enqueued` 模式下，`greptime_logstore_object_store_wal_unpersisted_bytes` 显示 WAL 与 `max_unpersisted_bytes` 比较的积压大小。参见 [`enqueued` 模式的写入等待或失败](#enqueued-模式的写入等待或失败)。

### 4. 检查报错和限流

Datanode 的对象存储客户端会先重试限流之类的临时错误，WAL 看不到这些错误。每次重试都会记录一条以 `Retry after` 开头的警告，后面是错误内容。这些警告涵盖所有对象存储请求，不只是 WAL。因此，限流首先表现为上传变慢，`create_seconds` 包含这些重试。

只有客户端放弃重试之后，`greptime_logstore_object_store_wal_create_failures_total` 才会增长。`durable` 模式下，等待该对象的写入随即失败。等待后续尚未确认的对象的写入也会失败。需要检查什么、如何处理，参见[对象存储报错或限流](#对象存储报错或限流)。

### 5. 检查重启、迁移或故障切换变慢

- **重启。** 启动时，WAL 会列出该 Datanode 的所有 WAL 对象，并且只读取每个对象的头部、尾部和 footer 来重建 WAL 索引。`greptime_logstore_object_store_wal_recovery_seconds` 统计一次成功恢复的耗时。之后每个 Region 在打开时从 WAL 读取自己的写入，`greptime_logstore_object_store_wal_read_seconds` 统计这些读取的耗时。
- **迁移和故障切换。** 新的 Datanode 在后台回放数据 Region 的 WAL 尾部，并写入 SST 文件。
  - `greptime_mito_tail_replay_elapsed` 按 `type` 统计这些 SST 写入的耗时。`greptime_mito_tail_replay_bytes_total` 和 `greptime_mito_tail_replay_file_total` 统计写入的字节数和文件数。
  - `read_seconds` 不包含从原 Datanode 的 WAL 读取尾部的时间。
  - Metric Engine 的元数据 Region 没有后台回放，参见[工作方式](/enterprise/deployments-administration/object-store-wal.md#工作方式)。
  - 数据 Region 在迁移完成后立即接受写入，因此回放推迟的是读取，而不是写入。写入恢复之前的延迟，参见[故障切换期间](#故障切换期间)。
- **WAL 持续增长。** 如果 `greptime_logstore_object_store_wal_indexed_objects` 一直增长，而 `greptime_logstore_object_store_wal_deleted_objects_total` 不变，说明 WAL 没有被回收，每次重启要读取的内容也越来越多。可能的原因包括：
  - 有 Region 没有 flush。参见[垃圾回收](/user-guide/deployments-administration/wal/object-store-wal.md#垃圾回收)。
  - 另一个 Datanode 回放该 WAL 中的尾部时持续失败。参见 [WAL 尾部回放持续失败](#wal-尾部回放持续失败)。

`opendal_*` 指标没有路径标签。如果 WAL 与表数据共用存储，在这些指标中无法把 WAL 的请求与表数据的请求区分开，参见[指标](#指标)。
