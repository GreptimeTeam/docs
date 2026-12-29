---
keywords: [GreptimeDB, 资源标识维护, metasrv, 元数据, 维护, 待分配表 ID, 表 ID]
description: 介绍如何维护和更新 GreptimeDB 集群中的资源标识（ID），包括在元数据恢复后重置待分配表 ID。
---

# 资源标识（ID）管理

资源标识（ID）管理主要用于在从[元数据备份](/user-guide/deployments-administration/manage-metadata/restore-backup.md)恢复集群时，手动设置资源标识（如表 ID）。这是因为备份文件可能未包含最新的`待分配表 ID`值，如果不及时重置，可能会导致资源冲突或数据不一致。

本文介绍恢复流程中的一个步骤，完整流程参见[从元数据快照恢复集群](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md)。

### 理解表 ID 及 待分配表 ID 的关系

在 GreptimeDB 中：
- **表 ID**：每个表都有一个唯一的数字标识符，用于数据库内部识别和管理表
- **待分配表 ID（Next Table ID）**：系统预留的下一个可用的表 ID 值。当创建新表时，系统会自动分配这个 ID 给新表，然后将`待分配表 ID`递增。Metasrv 每次预留 10 个 ID，因此 API 返回的值可能比实际分配的下一个 ID 大，最多大 10

**举例说明：**
- 假设当前集群中已有表 ID 为 1001、1002、1003 的表
- 下一个分配的表 ID 是 1004。由于 Metasrv 会预留一段 ID，API 返回的值可能更大
- 当创建新表时，系统分配 ID 1004 给新表，并将`待分配表 ID`更新为 1005
- 如果从备份恢复时，`待分配表 ID`仍然是 1002，就会与现有表 ID 1002、1003 产生冲突（通常你会在 Datanode 启动时遇到 `Region 1024 is corrupted, reason: ` 的错误）


通常情况下，资源标识（ID）由数据库自动维护，无需人工干预。但在某些特殊场景下（如从元数据备份恢复集群，且备份后集群又创建了新表），备份中的`待分配表 ID`可能已经落后于实际集群状态，此时需要手动调整。

### 判断是否需要设置待分配表 ID

将恢复后集群的`待分配表 ID` 与原集群已经达到的值进行比较。恢复后集群的 `INFORMATION_SCHEMA.TABLES` 只包含快照中的表，因此请按第 2 步获取原集群的值。

1. 通过 API 获取恢复后集群的`待分配表 ID`（见[获取待分配的表 ID](#获取待分配的表-id)）。
2. 确定原集群的`待分配表 ID` 已经增长到多少：
   - 如果原集群的 Metasrv 仍然可用，先暂停原集群的 Procedure Manager，等待在途 procedure 结束（即[设置待分配的表 ID](#设置待分配的表-id)的第 1、2 步），再通过同一 API 获取其`待分配表 ID`。
   - 如果原集群已不可用，按以下方法计算一个大于所有已分配 ID 的值：
     1. 取第 1 步的值与“共享存储中最大的表 ID 加 1”两者中较大的一个。每张拥有独立数据文件的表都有一个以表 ID 命名的目录，在存储根目录下的路径为 `data/<catalog>/<schema>/<table_id>/`。Metric Engine 的逻辑表没有自己的目录，因此只看目录无法得到已使用的最大 ID。
     2. 为备份之后分配的 ID 加上余量。余量要大于备份之后建表的次数（包括逻辑表和失败的建表），并为每次 Metasrv 重启或 leader 切换再加 10。Prometheus Remote Write 和 OTLP 指标写入会为每个指标名创建一张逻辑表。

     表 ID 是 32 位整数，不要求连续，余量可以取大一些。例如，较大值为 1034，备份之后建表不到 10,000 张，可以将`待分配表 ID` 设置为 101034。如果无法估计建表数量，请保持 DDL 和写入暂停，先从写入端或 Metasrv 日志中确认。
3. 如果第 2 步得到的值大于第 1 步的值，按照[设置待分配的表 ID](#设置待分配的表-id)将`待分配表 ID` 设置为第 2 步的值；否则无需修改。

`set-next-id` 只接受大于恢复后集群当前`待分配表 ID` 的值。


你可以通过 Metasrv 的 HTTP 接口获取或设置`待分配的表 ID`：`http://{METASRV}:{HTTP_PORT}/admin/sequence/table/next-id`（获取）和 `http://{METASRV}:{HTTP_PORT}/admin/sequence/table/set-next-id`（设置）。请注意，此接口监听 Metasrv 的 `HTTP_PORT`，默认为 `4000`。

本页的所有 `POST` 请求都要发送给 leader Metasrv。`GET /admin/leader` 返回 leader 的 gRPC 地址，请使用该节点的 HTTP 地址。其他节点会返回 HTTP `503` 和错误码 `1012`。查询状态的 `GET` 请求在任何节点上都能成功，不能用来判断该节点是否为 leader。

### 设置待分配的表 ID

要安全地更新`待分配的表 ID`，请按照以下步骤操作：

1. **阻止新的 procedure 提交** - 暂停 Procedure Manager，新提交的 procedure 会被拒绝，建表也在其中。已经受理的 procedure 不会被挂起或取消，它们及其子 procedure 会继续执行完毕。详见[阻止元数据变更](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md)。
2. **等待在途 procedure 结束** - 轮询直到没有仍在进行的 procedure：

   ```sql
   SELECT procedure_id, procedure_type, status
   FROM INFORMATION_SCHEMA.PROCEDURE_INFO
   WHERE status IN ('Running', 'Retrying', 'PrepareRollback', 'RollingBack');
   ```

   查询返回空结果后方可继续。`Done`、`Failed`、`Poisoned` 等终态不在筛选范围内：这些 procedure 已经执行结束并释放了锁，只是记录会保留到后台清理为止。若等待超出预期仍有 procedure 在运行，请停止操作排查原因，不要继续修改 sequence。参见 [PROCEDURE_INFO](/reference/sql/information-schema/procedure-info.md)。
3. **启用集群恢复模式** - 设置`待分配的表 ID`只允许在恢复模式下进行。详情请参阅[集群恢复模式](/user-guide/deployments-administration/maintenance/recovery-mode.md)。
4. **设置待分配的表 ID** - 通过 HTTP 接口设置`待分配的表 ID`。
5. **重启 metasrv 节点** - 这确保新的`待分配的表 ID`被正确设置。重启后等待选出 leader，用 `GET /admin/leader` 重新确认 leader。在 leader 上先确认恢复模式与 Procedure Manager 的暂停状态均未改变，再验证新的`待分配的表 ID`。
6. **禁用集群恢复模式** - 随后恢复 Procedure Manager，集群回归正常运行。如果请求返回错误码 `1012`，请重新确认 leader 并再次发送。如果正在从元数据快照恢复集群，跳过这一步：保持恢复模式开启、Procedure Manager 暂停，继续[启动 Datanode 和 Frontend](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md#第-6-步启动-datanode-和-frontend)。

:::warning
恢复模式本身并不阻止 DDL，它只是 `set-next-id` 接口的前置条件，同时放宽 Datanode 的启动检查。真正阻止新元数据变更的是暂停 Procedure Manager。
:::

通过发送 POST 请求到 `/admin/sequence/table/set-next-id` 端点设置`待分配的表 ID`：

```bash
curl -X POST 'http://localhost:4000/admin/sequence/table/set-next-id' \
  -H 'Content-Type: application/json' \
  -d '{"next_table_id": 2048}'
```

预期输出（`next_table_id` 可能不同）：

```bash
{"next_table_id":2048}
```

### 获取待分配的表 ID

```bash
curl -X GET 'http://localhost:4000/admin/sequence/table/next-id'
```

预期输出（`next_table_id` 可能不同）：

```bash
{"next_table_id":1254}
```
