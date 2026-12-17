---
keywords: [Admin API, 健康检查, leader 查询, 心跳检测, 维护模式, 恢复模式, table id sequence, Drain Datanode, Procedure 状态]
description: 介绍 Metasrv 用于状态检查、集群控制、Drain Datanode 和元数据恢复的 Admin API。
---

# Admin API

:::tip
默认情况下，Metasrv 仅通过 HTTP 端口（`http.addr`，默认 `127.0.0.1:4000`）提供 `/admin` 接口。RPC 端口（默认 `3002`）可按需开放维护模式接口。
:::

Admin API 用于查询 Metasrv 状态、控制集群和修复元数据。默认情况下，`/admin/*` 允许匿名访问，请限制对 HTTP 端口的网络访问。配置 Metasrv 的 [`user_provider`](/user-guide/deployments-administration/configuration.md#metasrv-only-configuration) 后，所有管理请求（包括 `GET /admin/health`）都需要认证和管理权限。静态和文件监听两种 User Provider 允许默认权限、`rw` 和 `wo` 用户访问，拒绝 `ro` 用户。请使用 [HTTP TLS](/user-guide/deployments-administration/configuration.md#http-tls) 保护凭据。
本页介绍以下 API：

- /health
- /leader
- /heartbeat
- /node-lease
- /datanode
- /maintenance
- /procedure-manager
- /procedure/status
- /recovery
- /sequence/table

所有这些 API 都在父资源 `/admin` 下。

以下示例假设 Metasrv 的 HTTP 端口为 `4000`。Admin API 默认返回 JSON。需要文本时，请设置 `Accept: text/plain`。如果 `Accept` 同时明确接受 `application/json` 和 `text/plain`，则返回 JSON；`q=0` 表示不接受该类型。`Accept` 不改变 HTTP 状态码，也不替代用于声明请求体格式的 `Content-Type`。

## /health HTTP 端点

`GET /admin/health` 返回 HTTP 服务的状态。它不检查当前 Metasrv 是否为 leader，也不检查外部依赖是否可用。

### 定义

```bash
curl -X GET http://localhost:4000/admin/health
```

### 示例

#### 请求

```bash
curl -X GET http://localhost:4000/admin/health
```

#### 响应

```json
{"status":"OK"}
```

已有脚本如果读取纯文本 `OK`，可使用以下命令保留原有响应（包括末尾的换行符）：

```bash
curl -H 'Accept: text/plain' http://localhost:4000/admin/health
```

## /leader HTTP 端点

`GET /admin/leader` 返回 leader 的 RPC 地址，而不是 HTTP 地址。未配置选举时，JSON 响应为 `{"leader":null}`。文本响应只包含地址；未配置选举时为 `election info is None`。

### 定义

```bash
curl -X GET http://localhost:4000/admin/leader
```

### 示例

#### 请求

```bash
curl -X GET http://localhost:4000/admin/leader
```

#### 响应

```json
{"leader":"127.0.0.1:3002"}
```

## /heartbeat HTTP 端点

`/heartbeat` 端点接受 GET HTTP 请求，你可以使用此端点查询所有数据节点的心跳。

你还可以查询指定 `addr` 的数据节点的心跳数据，但在路径中指定 `addr` 是可选的。

### 定义

```bash
curl -X GET http://localhost:4000/admin/heartbeat
```

| 查询字符串参数 | 类型   | 可选/必选 | 定义                |
|:---------------|:-------|:----------|:--------------------|
| addr           | String | 可选      | 数据节点的地址。    |

### 示例

#### 请求

```bash
curl -X GET 'http://localhost:4000/admin/heartbeat?addr=127.0.0.1:4100'
```

#### 响应

```json
[
  [
    {
      "timestamp_millis": 1677049348651,
      "id": 1,
      "addr": "127.0.0.1:4100",
      "rcus": 0,
      "wcus": 0,
      "region_num": 2,
      "region_stats": [],
      "topic_stats": [],
      "node_epoch": 0,
      "datanode_workloads": {
        "types": []
      },
      "gc_stat": null
    }
  ]
]
```

要查看心跳查询示例，请运行：

```bash
curl http://localhost:4000/admin/heartbeat/help
```

```json
{"examples":["GET /admin/heartbeat","GET /admin/heartbeat?addr=127.0.0.1:3001"]}
```

文本格式保留旧版帮助中的缩进和 `/heartbeat` 路径。实际请求必须使用 `/admin/heartbeat`。

## /node-lease HTTP 端点

`/node-lease` 返回 Metasrv 当前记录的 Datanode lease，可用于判断 Metasrv 是否仍将某个 Datanode 视为存活。

```bash
curl -X GET http://localhost:4000/admin/node-lease
```

## /datanode HTTP 端点

这些端点用于对 Datanode 执行 Drain，并控制 Metasrv 是否可以向该节点放置 Region。它们面向计划内的节点下线与维护，完整流程请参阅 [Drain Datanode](/user-guide/deployments-administration/maintenance/drain-datanode.md)。

- `POST /admin/datanode/drain`：提交一个异步 Procedure，迁移该 Datanode 上的 Leader Region。
- `POST /admin/datanode/mark-schedulable`：允许 Metasrv 再次向该 Datanode 放置 Region。
- `GET /admin/datanode/scheduling/status`：查询该 Datanode 是否可调度。

`/drain` 和 `/mark-schedulable` 接受 JSON 请求体，`/scheduling/status` 接受 `node_id` 查询字符串参数：

```bash
curl -X POST 'http://localhost:4000/admin/datanode/drain' \
  -H 'Content-Type: application/json' \
  -d '{"node_id": 1, "target_node_id": 2, "parallelism": 8, "strategy": "fail_fast", "timeout": "30m"}'
```

```json
{"procedure_id":"a3b9f746-81c2-4e65-9d07-6f2c8b104ea5"}
```

请求支持可选字段 `target_node_id`、`parallelism`（1–32，默认 `4`）、`strategy`（默认 `try_all`，可选 `fail_fast`）和 `timeout`（默认 `20m`）。`parallelism`、`strategy` 和 `timeout` 显式传入 `null` 会被拒绝；各字段的含义参见[Drain Datanode](/user-guide/deployments-administration/maintenance/drain-datanode.md)。Drain 以 Procedure 形式运行，因此响应会立即返回 `procedure_id`。

```bash
curl -X POST 'http://localhost:4000/admin/datanode/mark-schedulable' \
  -H 'Content-Type: application/json' \
  -d '{"node_id": 1}'

curl -X GET 'http://localhost:4000/admin/datanode/scheduling/status?node_id=1'
```

这两个调度请求都返回：

```json
{"node_id":1,"schedulable":true}
```

`scheduling/status` 返回当前状态；`mark-schedulable` 恢复调度，重复调用也会成功，并返回 `"schedulable": true`。

使用时的注意事项：

- 三个端点都必须向 leader Metasrv 发送请求。follower 返回 HTTP `503` 和错误码 `1012`。
- Drain 会先标记节点不可调度，再开始迁移。无论 Procedure 成功还是失败，结束后节点都保持不可调度，直到 `mark-schedulable` 成功。
- 只迁移 Leader Region；Follower Region 留在该节点上，Drain 也不会停止 Datanode 进程。
- 同一 Datanode 已有 Drain 在跟踪时，再次提交 Drain（包括完全相同的请求）会被拒绝。应通过 `/procedure/status` 跟踪正在运行的 Procedure。
- 同一节点正在 Drain 时，`mark-schedulable` 会被拒绝。
- Metasrv 重启后尚未完成 Procedure 恢复时，Drain 提交和 `mark-schedulable` 都会被拒绝。
- Drain 的时间预算默认为提交后 20 分钟，最多同时迁移 4 个 Leader Region。可通过 `timeout` 和 `parallelism` 按请求覆盖这些默认值。

## /maintenance HTTP 端点

维护模式在升级、计划停机等操作期间临时禁用自动集群管理。它对集群的具体影响参见[集群维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md)。

如需兼容早于 `v0.6.0` 的 GreptimeDB Operator，请按[维护模式指南](/user-guide/deployments-administration/maintenance/maintenance-mode.md#使用-greptimedb-operator)设置 `GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE=true` 并重启 Metasrv。重启后，RPC 端口也提供 `/admin/maintenance` 及其子端点。

`/maintenance` 端点支持以下 HTTP 请求：

- `GET /admin/maintenance` 或 `GET /admin/maintenance/status`：查询维护模式状态。
- `POST /admin/maintenance/enable`：启用维护模式。
- `POST /admin/maintenance/disable`：禁用维护模式。

响应体使用以下格式：

```json
{
  "enabled": true
}
```

## /procedure-manager HTTP 端点

该端点用于管理 Procedure Manager 状态。有关更多详细信息，请参阅[防止元数据变更](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md)。

`/procedure-manager` 端点支持以下 HTTP 请求：

- `GET /admin/procedure-manager/status`：查询 Procedure Manager 状态。
- `POST /admin/procedure-manager/pause`：暂停 Procedure Manager。
- `POST /admin/procedure-manager/resume`：恢复 Procedure Manager。

响应体使用以下格式：

```json
{
  "status": "running"
}
```

## /procedure/status HTTP 端点

`GET /admin/procedure/status?procedure_id=<uuid>` 返回提交到 leader Metasrv 的 Procedure 状态，可用于跟踪 `/datanode/drain` 发起的 Drain。SQL 函数 `ADMIN procedure_state` 返回相同的状态。

```bash
curl -X GET 'http://localhost:4000/admin/procedure/status?procedure_id=a3b9f746-81c2-4e65-9d07-6f2c8b104ea5'
```

```json
{"procedure_id":"a3b9f746-81c2-4e65-9d07-6f2c8b104ea5","status":"Done","error":null}
```

`status` 取值为 `Running`、`Done`、`Retrying`、`Failed`、`PrepareRollback`、`RollingBack` 或 `Poisoned`。Procedure 正在失败或已经失败时，`error` 包含失败信息，其他情况下为 `null`。当 Drain 无法迁移部分 Region 时，它们会列在 `error` 中；以 `Done` 结束的 Drain 不报告迁移数量。`Done` 只表示 Drain 没有更多需要提交的迁移。Metasrv 重启后，已恢复的迁移可能仍在运行，因此在将节点下线前，请按[Drain Datanode](/user-guide/deployments-administration/maintenance/drain-datanode.md)中的步骤确认 Region 分布。

该端点必须发送到 leader Metasrv，且不受 Procedure Manager 暂停开关影响。

## /recovery HTTP 端点

Recovery mode 控制手动修改 table ID sequence 等元数据修复端点。它只用于恢复工作，不用于常规维护。

- `GET /admin/recovery/status`：查询 recovery mode 是否开启。
- `POST /admin/recovery/enable`：开启 recovery mode。
- `POST /admin/recovery/disable`：关闭 recovery mode。

响应体格式如下：

```json
{
  "enabled": true
}
```

修复完成后应关闭 recovery mode。如果只是计划暂停自动集群操作，应使用[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md)。

## /sequence/table HTTP 端点

这些端点用于检查或修复 table ID sequence：

- `GET /admin/sequence/table/next-id`：返回下一个 table ID，但不执行分配。
- `POST /admin/sequence/table/set-next-id`：推进下一个 table ID。

设置 sequence 前必须开启 recovery mode。新值必须大于当前值，不能通过该 API 回退 sequence。Recovery mode 只是该 API 的前置条件，不能阻止 DDL。执行该操作时，必须遵循[管理 Table ID Sequence](/user-guide/deployments-administration/maintenance/sequence-management.md)中的完整集群操作流程。

```bash
curl -X POST \
  -H 'Content-Type: application/json' \
  -d '{"next_table_id": 2048}' \
  http://localhost:4000/admin/sequence/table/set-next-id
```

该操作会影响后续新表分配到的 ID。

## 错误响应

Admin API 自身产生的错误响应使用协商的格式，并包含 `x-greptime-err-code` 响应头。如果请求在 HTTP 中间件中超时，则返回 HTTP `408`，响应体为空，不包含该响应头。例如，对已有 Drain 在运行的节点再次提交 Drain 时，返回 HTTP `500`，默认的 JSON 响应如下：

```json
{"code":1006,"error":"Another drain procedure is running for datanode: 1","execution_time_ms":0}
```

- HTTP `401`：未提供凭据或凭据无效。
- HTTP `403`（`PermissionDenied`，错误码 `7006`）：已认证的用户没有管理权限。
- `1012`（`NotLeader`，HTTP `503`）：向 follower 发送了需要 leader 处理的请求。请改用 leader 的 HTTP 地址。 需要 leader 处理的请求包括所有 `/datanode` 端点、`/procedure/status`，以及 `/maintenance`、`/procedure-manager`、`/recovery` 和 `/sequence/table` 下的 POST 操作。
- `1006`（`IllegalState`，HTTP `500`）：该节点已有 Drain 在运行；恢复调度时该节点正在 Drain；或 Metasrv 尚未完成 Procedure 恢复。
- `1004`（`InvalidArguments`，HTTP `400`）：Drain 的目标节点与源节点相同；`parallelism` 超出 1–32；`timeout` 为零或大到无法调度；或 `procedure_id` 格式不合法。
- `1013`（`ResourceNotFound`，HTTP `404`）：`procedure_id` 是有效的 UUID，但找不到对应的 Procedure。已结束的 Procedure 状态可能过期，因此该错误不能证明 Procedure 从未提交过。不要仅凭该错误重新提交操作。
- 请求参数或请求体解析失败时，错误码为 `1004`。JSON 语法错误或查询参数无效返回 HTTP `400`，请求体缺少 JSON 类型声明或类型不符返回 HTTP `415`，JSON 语法正确但字段缺失或类型错误返回 HTTP `422`。访问不存在的端点返回 HTTP `404`，使用端点不支持的方法返回 HTTP `405`。

设置 `Accept: text/plain` 时，响应体只包含错误消息。两种格式的 HTTP 状态码和 `x-greptime-err-code` 响应头相同。例如，以下请求返回 HTTP `404`，错误码为 `1004`，正文为 `Admin endpoint not found`：

```bash
curl -i -H 'Accept: text/plain' http://localhost:4000/admin/no-such-endpoint
```
