---
keywords: [GreptimeDB, 维护模式, metasrv, 集群管理, region 调度, 自动平衡, 故障转移, 升级, 维护]
description: 介绍如何管理 GreptimeDB 集群维护模式，以便在防止自动 region 调度和故障转移的同时安全地执行升级和维护等操作。
---

# 集群维护模式

集群维护模式是 GreptimeDB 中的一个安全特性，用于临时禁止集群的自动调度操作。

该模式在以下情况下特别有用：
- 集群部署
- 集群升级
- 计划停机
- 任何可能暂时影响集群稳定性的操作


## 何时使用维护模式

### 使用 GreptimeDB Operator
启用 Region Failover 时，GreptimeDB Operator 会在升级过程中重启 Datanode 期间开启维护模式，完成后关闭。如果启用了 [GC](/user-guide/deployments-administration/manage-data/gc.md) 但没有启用 Region Failover，请在升级前手动开启维护模式，升级完成后再关闭，参见[升级步骤](/user-guide/deployments-administration/upgrade-procedure.md#使用-greptimedb-operator-升级集群)。

默认情况下，Metasrv 仅通过 HTTP 端口（默认 `4000`）提供维护模式接口。GreptimeDB Operator 从 `v0.6.0` 起使用该端口，无需额外配置。

早于 `v0.6.0` 的 GreptimeDB Operator 会向 RPC 端口（默认 `3002`）发送维护模式请求。使用这些版本时，请在现有的 `GreptimeDBCluster` 资源中为每个 Metasrv 实例设置以下环境变量：

Operator 不会合并这两个环境变量列表。请保留 `spec.meta.template.main.env` 中的已有配置，并将 Metasrv 需要从 `spec.base.main.env` 继承的环境变量也加入该列表。

```yaml
spec:
  meta:
    template:
      main:
        env:
          - name: GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE
            value: "true"
```

Metasrv Pod 重启后，HTTP 端口继续提供维护模式接口，RPC 端口在提供 gRPC 服务的同时也提供 `/admin/maintenance` 及其子端点，并支持旧版查询参数形式。例如，`GET /admin/maintenance?enable=true` 会**启用**维护模式。其他 `/admin/*` 端点仍只能通过 HTTP 端口访问。

两个端口使用相同的 `user_provider` 认证和权限检查。只有 Metasrv leader 可以启用或停用维护模式。

要验证配置，可以分别通过两个端口查询维护模式状态。以下示例假设本机可通过默认端口访问 Metasrv：

```bash
curl --fail http://localhost:4000/admin/maintenance/status
curl --fail http://localhost:3002/admin/maintenance/status
```

两个请求都应成功，并返回相同的维护模式状态。开启端口兼容并不会自动启用维护模式。

### 不使用 GreptimeDB Operator
当不使用 GreptimeDB Operator 升级集群时，**在以下情况下必须手动启用 Metasrv 的维护模式**：
1. 部署新集群（在 metasrv 节点就绪后启用维护模式）
2. Datanode 节点滚动升级
3. Metasrv 节点升级
4. Frontend 节点升级
5. 任何可能暂时影响节点可用性的操作

在集群部署/升级完成后，你可以停用维护模式。

## 维护模式的影响

当维护模式启用时：
- Region Balancer（如果启用）将暂停
- Region Failover（如果启用）将暂停
- [GC](/user-guide/deployments-administration/manage-data/gc.md)（如果启用）将暂停，手动 GC 请求会被拒绝
- 手动操作/迁移 Region 仍然可行
- 集群读、写服务正常工作
- 监控和指标收集继续运行

## 管理维护模式
维护模式可以通过 Metasrv 的 HTTP 接口启用和禁用：`http://{METASRV}:{HTTP_PORT}/admin/maintenance/enable` 和 `http://{METASRV}:{HTTP_PORT}/admin/maintenance/disable`。请注意，此接口监听 Metasrv 的 `HTTP_PORT`，默认为 `4000`。

### 启用维护模式

:::danger
调用运维模式接口后，请务必检查接口返回的 HTTP 状态码为 200，并确认响应内容符合预期。如果出现异常或接口行为不符合预期，请谨慎操作，并避免继续执行集群升级等高风险操作。
:::

通过发送 POST 请求到 `/admin/maintenance/enable` 端点启用维护模式。

```bash
curl -X POST 'http://localhost:4000/admin/maintenance/enable'
```

预期输出：
```bash
{"enabled":true}
```

如果遇到任何问题或意外行为，请不要继续进行维护操作。

### 停用维护模式

:::danger
在关闭运维模式之前，必须确认**所有组件均已恢复至正常状态**。
:::

通过发送 POST 请求到 `/admin/maintenance/disable` 端点停用维护模式。

在停用维护模式之前：
1. 确保所有组件健康且正常运行
2. 验证所有节点是否正确加入集群

```bash
curl -X POST 'http://localhost:4000/admin/maintenance/disable'
```

预期输出：
```bash
{"enabled":false}
```

### 检查维护模式状态

通过发送 GET 请求到 `/admin/maintenance/status` 端点检查维护模式状态。

```bash
curl -X GET http://localhost:4000/admin/maintenance/status
```

预期输出：
```bash
{"enabled":false}
```

## 故障排除

### 常见问题

1. **无法启用维护模式**
   - 验证 Metasrv 是否正在运行且可访问
   - 检查你是否具有正确的权限
   - 确保 HTTP 端口正确
   - 如果返回 HTTP `503` 和 `The requested meta node is not leader`，将请求发送到 Metasrv leader

### 最佳实践

1. 在操作前后始终验证维护模式状态
2. 准备好回滚计划
3. 监控集群健康状况
4. 记录所有维护期间进行的更改
