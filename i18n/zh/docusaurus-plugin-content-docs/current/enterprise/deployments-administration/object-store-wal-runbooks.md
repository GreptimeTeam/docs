---
keywords: [企业版, 集群, 对象存储 WAL, 告警, Prometheus, 处理手册, Region Failover, 预览]
description: GreptimeDB 企业版集群对象存储 WAL 的监控指标、Prometheus 告警规则示例和故障处理手册，以及故障切换期间客户端会看到的情况。
---

# 对象存储 WAL 的告警与处理手册

:::warning 预览功能

集群模式的对象存储 WAL 是 GreptimeDB 企业版的预览功能。请先阅读[集群模式的对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md)，本文沿用其中的术语和部署要求。

:::

本文列出需要关注的指标、告警规则示例、故障切换期间客户端会看到的情况，以及告警触发后的处理方法。下列指标都由 Datanode 的 `/metrics` 接口导出。

## 指标

| 指标 | 类型 | 含义 |
| --- | --- | --- |
| `greptime_logstore_object_store_wal_poisoned_total` | Counter | WAL 遇到了无法恢复的错误，在 Datanode 重启之前拒绝所有需要该 WAL 的写入。 |
| `greptime_mito_tail_replay_failure_total` | Counter | WAL 尾部回放失败的次数。回放失败后，最多等待 30 秒就会重试，因此回放持续失败时，该指标会持续增长。 |
| `greptime_logstore_object_store_wal_create_failures_total` | Counter | 创建 WAL 对象时对象存储没有确认的次数，同一个对象可能失败多次。`durable` 模式下，等待该对象的写入会失败；`enqueued` 模式下会重新上传。 |
| `greptime_logstore_object_store_wal_create_conflicts_total` | Counter | 上传 WAL 对象时，发现同一路径下已有内容不同的对象的次数。参见 [WAL 进入不可恢复状态](#wal-进入不可恢复状态)。 |
| `greptime_logstore_object_store_wal_failing` | Gauge | 仅用于 `enqueued` 模式。对象存储以重试无法解决的错误（例如拒绝访问）拒绝上传时为 1，期间需要该 WAL 的新写入会被拒绝。 |
| `greptime_logstore_object_store_wal_rejected_appends_total` | Counter | `failing` 为 1 期间被拒绝的写入数。 |
| `greptime_logstore_object_store_wal_stalled_appends_total` | Counter | 因上传跟不上而被暂缓的写入数。`enqueued` 模式下，还包括因积压达到 `max_unpersisted_bytes` 或 `max_unpersisted_age` 而被暂缓的写入。 |
| `greptime_logstore_object_store_wal_stalled_append_seconds` | Histogram | 被暂缓的写入等待的时间。 |
| `greptime_logstore_object_store_wal_seal_to_durable_seconds` | Histogram | 从写入攒成一批到对象存储保存成功的时间，包括重试。 |
| `greptime_logstore_object_store_wal_io_permission_unavailable` | Gauge | Datanode 没有来自 Metasrv 的有效租约时为 1，此时 WAL 既不上传也不删除对象。 |
| `opendal_http_status_errors_total` | Counter | 返回 HTTP 错误状态码的对象存储请求数，包括被重试的请求。标签包括 `operation`、`status_code`、`namespace`（即 bucket 或 container）和 `root`。 |
| `opendal_operation_errors_total` | Counter | 重试之后仍然失败的对象存储操作数。`error` 标签是错误类型，例如 `RateLimited` 或 `PermissionDenied`。 |

`opendal_*` 指标涵盖 Datanode 的所有对象存储请求，包括表数据的请求。只有当 WAL 使用的存储不存放表数据，并且在 `scheme`、`namespace` 或 `root` 上与表数据的存储不同时，才能单独看出 WAL 的请求。

没有指标显示哪些 Region 有待回放的 WAL 尾部、某个 Region 已经等待回放多久，或者有多少读取因此被拒绝。

### 指标缺失

其中很多指标在当前 Datanode 进程中第一次发生相应事件之后，才会出现在 `/metrics` 中。在此之前，`greptime_logstore_object_store_wal_poisoned_total`、`greptime_mito_tail_replay_failure_total` 和 `greptime_logstore_object_store_wal_failing` 都不存在；`opendal_http_status_errors_total` 和 `opendal_operation_errors_total` 的每组标签也在第一次出错时才出现。序列一旦出现，就会保留到 Datanode 重启：问题解决之后，Counter 仍保留原来的值，`failing` 则回到 0。下面的规则考虑了这一点：

- 在同一个 Datanode 进程内，`increase(metric[5m]) > 0` 需要区间内两个样本之间有增长。重启会让 Counter 归零。`increase()` 把数值下降视为归零，并把区间内归零前后的增长加在一起，因此重启后不久触发的告警可能包含上一个进程的事件。区间内只有一个样本时，`increase()` 不返回结果；有两个相同的样本时，它返回 0，被 `> 0` 过滤掉。新序列第一次被采集到的值没有更早的样本，因此采集之前发生的事件都看不到，只有之后再次增长，表达式才会成立。带 `for` 的告警要在表达式持续成立这么久之后才会触发。这类规则只适用于问题持续时会反复发生的事件。
- 对 Counter（例如 `greptime_logstore_object_store_wal_poisoned_total`）来说，`metric > 0` 从第一次采集到该序列起成立，一直到 Datanode 重启。对 Gauge（例如 `greptime_logstore_object_store_wal_failing`）来说，只有 Prometheus 在规则的 `for` 时长内一直看到正值，告警才会触发，持续时间更短的情况会被漏掉。
- 不要用 `absent(metric)` 告警。序列不存在才是正常状态，而且只有在所有采集目标都没有该序列时，`absent()` 才返回结果，结果中也没有 `instance` 标签。它无法指出是哪个 Datanode 出了问题，只要有一个 Datanode 发生事件就不再返回结果。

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
      # 回放失败后，最多 30 秒就会重试。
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

`greptime_logstore_object_store_wal_stalled_appends_total` 在写入开始等待时计数。有写入在等待时，WAL 不再接收后续写入，因此如果上传完全停止，该计数只增加一次，`ObjectStoreWalStalled` 告警可能不会触发。这时 Datanode 上需要 WAL 的写入都无法完成，`greptime_logstore_object_store_wal_created_objects_total` 不再增长，和 Datanode 空闲时一样。该计数只统计上传成功的次数，第一次上传成功之前它不存在。要区分上传停滞和 Datanode 空闲，请检查在没有上传成功的这段时间里，客户端是否有写入在等待或超时。`rate(greptime_mito_write_rows_total[5m])` 只能作为参考：它统计 Datanode 写入的所有行，包括跳过 WAL 的写入，而且它的时间范围可能包含停滞之前的写入。

## 故障切换期间

本节适用于在 Metasrv 上设置了 `enable_region_failover = true`、并且没有处于[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md#检查维护模式状态)的集群，维护模式会暂停故障切换。Datanode 发生故障时，客户端会经历两个阶段：

1. **Metasrv 移走 Region 之前**，Frontend 仍然把这些 Region 的请求发往故障的 Datanode。由于无法连接该 Datanode，这些请求会失败。在下文的测试中，读写返回错误码 1003（`Internal`，HTTP 状态码 500）。超时或被取消的请求可能返回其他错误码。
2. **Region 移走之后**，写入恢复正常。如果数据 Region 有待回放的 WAL 尾部，它的读取会失败，返回错误码 4008（HTTP 状态码 503）和 `Region <region_id> still has WAL tails to recover`，直到回放完成。Metric Engine 的元数据 Region 没有这个阶段，参见[工作方式](/enterprise/deployments-administration/object-store-wal.md#工作方式)。

在一次使用默认 `heartbeat_interval` 和故障检测配置、少量数据、用 `kill -9` 终止 Datanode 的测试中，第一阶段持续了约 14 到 16 秒，第二阶段约 2 到 3.5 秒，其中大部分时间在等待下一次租约。这只是一次测试中的观察结果，不是保证。第一阶段取决于故障检测和租约；WAL 尾部越大、对象存储读取越慢，第二阶段就可能越长。

客户端应当对读取进行带退避的重试。失败的写入可能已经部分保存，例如位于其他 Datanode 上的 Region 的那部分行。如果能确定缺少哪些行，只重发这些行，并保留原来的时间戳和值。如果重发整个写入，必须使用完全相同的行，包括时间戳和值。即便如此，对于去重的表，重发的行也可能覆盖期间写入的更新的值。对于 [Append-Only 表](/user-guide/deployments-administration/performance-tuning/design-table.md#去重和-append-only)，重发会产生重复的行。如果时间戳由服务端填充（例如来自列的默认值），重发的行可能得到不同的时间戳，成为另一行。重发之前，请先确认哪些数据已经保存。

Metasrv 成为 Leader 之后，只有在 Region 的 Leader 所在 Datanode 通过心跳上报了该 Region 之后，或者自成为 Leader 起经过 `region_failure_detector_initialization_delay`（默认 10 分钟）、它根据表路由注册所有 Region 的 Leader 之后，才能检测到该 Region 的故障。如果 Datanode 在 Metasrv 成为 Leader 时已经宕机，或者在向新 Leader 发送第一次心跳之前发生故障，它的 Region 要等这段时间过去之后才会进行故障切换。例外是新 Leader 创建的表，其 Region 在建表时就会注册。

## 处理手册

### WAL 进入不可恢复状态

告警：`ObjectStoreWalPoisoned`。

- **含义**：该 Datanode 的 WAL 遇到了无法恢复的错误。在 Datanode 重启之前，所有需要该 WAL 的写入都会失败。`enqueued` 模式下，WAL 还会丢掉积压中已确认但尚未上传的写入，其中没有 flush 到 SST 文件的部分会在 Datanode 重启时丢失。Datanode 日志中的错误会说明原因。可能的原因之一是另一个进程也在向同一个 WAL 目录写入，例如两个进程使用了相同的节点 ID。
- **确认**：Datanode 日志中会记录写入失败的原因，例如 `WAL object already exists with different content`。如果 `greptime_logstore_object_store_wal_create_conflicts_total` 也有增长，很可能有其他进程写过这个目录。
- **处理**：检查所有可能以相同节点 ID 启动过其他进程的主机和 Pod。如果两个进程都还在运行，请停止对集群的写入，并在停止其中任何一个之前联系 Greptime 技术支持，因为每个进程的内存中都可能有另一个进程没有的写入。确认只有该 Datanode 在使用这个节点 ID 之后，请注意：重启 Datanode 会丢失该 Datanode 上既没有 flush 到 SST 文件、也不在 WAL 中的写入：`enqueued` 模式下被丢掉的积压，以及两种模式下所有跳过 WAL（`skip_wal`）写入的行。如果要保留这些写入，请先停止对该 Datanode 上 Region 的所有写入，包括在会话或单个请求中跳过 WAL 的写入，并保持停止直到重启。在写入停止期间、重启之前，用 [`ADMIN flush_region`](/reference/sql/admin.md) flush 该 Datanode 作为 Leader 的 Region。这些 Region 可以在 [`REGION_PEERS`](/reference/sql/information-schema/region-peers.md) 中查到：`peer_id` 为它的节点 ID，`is_leader` 为 `Yes`。对每个 Region 重复执行该语句，直到成功为止。WAL 进入不可恢复状态后，即使 flush 保存了数据，也可能因为之后清理 WAL 的步骤失败而返回错误。等到该 Region 在内存中已经没有数据时，该语句会立即成功。因此，成功就表示该 Region 当前在这个 Datanode 内存中的数据已经在 SST 文件中。它不能找回此前已经丢失的写入，例如 WAL 进入不可恢复状态之后，Region 被移走或被重新打开时丢失的写入。如果某个 Region 一直失败、在 WAL 进入不可恢复状态之后可能被移走或被重新打开，或者不能接受丢失这些写入，请在重启之前联系 Greptime 技术支持；否则重启 Datanode。如果无法启动，请联系 Greptime 技术支持。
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

### `enqueued` 模式的积压已满

告警：`enqueued` 模式下的 `ObjectStoreWalStalled`、`ObjectStoreWalFailing`。

- **含义**：`enqueued` 模式下，已确认的写入在上传之前保存在内存中。如果上传跟不上，积压会达到 `max_unpersisted_bytes` 或 `max_unpersisted_age`，需要该 WAL 的新写入要等待。如果 Datanode 同时失去了 Metasrv 的租约，这些写入会立即失败，暂缓写入的计数也不会增长。如果对象存储以拒绝访问、bucket 不存在等错误拒绝上传，`failing` 为 1，需要该 WAL 的新写入会失败，返回可重试的错误（HTTP 状态码 503）。积压中没有 flush 到 SST 文件的写入，会在 Datanode 崩溃时丢失；其中某个 Region 的写入，也会在该 Region 被另一个 Datanode 接管时丢失。
- **确认**：查看上传耗时，例如 `histogram_quantile(0.99, rate(greptime_logstore_object_store_wal_seal_to_durable_seconds_bucket[5m]))`。该直方图和 `greptime_logstore_object_store_wal_created_objects_total` 只统计对象存储确认过的上传。在写入等待期间，比较同一个 Datanode 进程的该计数的相邻样本：如果没有增长，说明这两次采集之间没有上传得到确认。跨越重启时，数值不变并不能说明什么，因为该计数会重新开始。`greptime_logstore_object_store_wal_create_failures_total` 和日志可以说明上传是否在尝试并且失败。查看 `opendal_http_status_errors_total`，确认是否有错误。`failing` 为 1 时，日志中会出现 `Object store WAL cannot upload its backlog of <n> objects`，之后还会出现 `Object store WAL still cannot upload its backlog`。如果 `greptime_logstore_object_store_wal_io_permission_unavailable` 为 1，说明 Datanode 失去了 Metasrv 的租约，不会上传，日志中会出现 `Object store WAL I/O permission unavailable`。请检查 Datanode 与 Metasrv 之间的连接。
- **处理**：修复对象存储、凭证或与 Metasrv 的连接。写入无需重启就会恢复。从 `failing` 状态恢复时，日志中会出现 `Object store WAL is no longer failing`；其他情况下，请确认写入能够完成，并且 `greptime_logstore_object_store_wal_created_objects_total` 重新开始增长。如果上传变慢但没有报错，请检查对象存储的延迟和请求限额。
- **不要**：在无法上传时重启或停止 Datanode。停止时它会先尝试上传积压，上传失败时，其中没有 flush 的写入会丢失。也不要为了消除写入等待而调大 `max_unpersisted_bytes` 或 `max_unpersisted_age`，这会让更多已确认的写入留在内存中，一旦崩溃就会丢失。
