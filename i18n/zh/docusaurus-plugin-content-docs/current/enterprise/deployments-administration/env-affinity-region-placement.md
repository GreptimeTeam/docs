---
keywords: [enterprise, metasrv, datanode, region placement, env affinity selector, availability zone]
description: 配置 GreptimeDB 企业版，将新建表的 Region 放置到与接收建表请求的 Frontend 处于同一可用区或地域的 Datanode 上。
---

# 配置基于环境亲和性的 Region Placement

启用环境亲和性后，新建表的 Region 会放置到与接收 `CREATE TABLE` 请求的 Frontend 处于相同环境（例如同一可用区或地域）的 Datanode 上。Frontend 和 Datanode 跨可用区或地域部署时，可以用它避免跨区流量带来的延迟和传输费用。

:::tip NOTE
此功能仅适用于企业版。请勿使用开源镜像启用此功能。如果你想使用此功能，请联系[我们](https://greptime.cn/contactus)。
:::

<AnchorAlias id="工作原理" />

## 配置 heartbeat 环境变量

为每个 Frontend 和 Datanode 进程设置表示所在位置的环境变量：

```shell
REGION=us-east
AZ=az-a
```

在每个 Frontend 和 Datanode 的顶层选项 `heartbeat_env_vars` 中列出这些变量名：

```toml
heartbeat_env_vars = ["REGION", "AZ"]
```

:::warning
不要在 `heartbeat_env_vars` 中包含敏感变量。变量值会发送到 Metasrv 并保存。
:::

关于 heartbeat 配置，请参阅 [Heartbeat 配置](/user-guide/deployments-administration/configuration.md#心跳配置)。

## 配置 Metasrv

在 Metasrv 配置中添加以下内容：

```toml
selector = "load_based"

[[plugins]]
[plugins.env_affinity_selector]
enable = true
affinity_keys = ["REGION", "AZ"]
fallback_selector = "error"
```

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `enable` | — | 设置为 `true` 以启用环境亲和性。 |
| `affinity_keys` | `["AZ"]` | 环境变量名。Frontend 和 Datanode 上这些变量的值必须相同。 |
| `fallback_selector` | `"error"` | 无法将 Region 放置在相同环境时的处理方式，见 [Fallback 行为](#fallback-行为)。 |

顶层选项 `selector` 可以是 `round_robin`、`lease_based` 或 `load_based`，用于在环境匹配的 Datanode 中进行选择。

## Fallback 行为

| `fallback_selector` | 行为 |
| --- | --- |
| `error` | 如果匹配环境中的 Datanode 数量不足，或 Frontend 没有上报 `affinity_keys` 中的全部变量，建表失败。Region 不会放置到匹配环境之外。 |
| `base_selector` | 建表成功，Region 可以放置到任意 Datanode 上，同时 Metasrv 输出一条 warning 日志。 |

不支持 `strict` 选项，请使用 `fallback_selector`。

## Kubernetes 示例

以下 Helm values 展示了一个跨 `az-a` 和 `az-b` 两个可用区部署的集群。每个 [datanode group](/enterprise/deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md) 通过 node selector 固定在对应的可用区。

请将 `az-a` 和 `az-b` 替换为节点上 `topology.kubernetes.io/zone` 标签的实际值。Frontend 从该标签读取 `AZ`，因此 datanode group 必须使用相同的值。

Frontend Pod 上的该标签由 Kubernetes 的 [Pod 拓扑标签](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/#pod-topology-labels)功能提供，Kubernetes 1.35 及以上版本默认启用。在 1.33 和 1.34 上，需要启用 feature gate `PodTopologyLabelsAdmission`。如果使用更早的版本，或无法启用该 feature gate，请[为每个可用区部署一个 frontend group](#为每个可用区部署一个-frontend-group)。缺少该标签时，如果 `fallback_selector = "error"`，建表会失败。

```yaml
frontend:
  replicas: 2
  configData: |
    heartbeat_env_vars = ["REGION", "AZ"]
  podTemplate:
    main:
      env:
        - name: REGION
          value: us-east
        - name: AZ
          valueFrom:
            fieldRef:
              fieldPath: metadata.labels['topology.kubernetes.io/zone']

datanode:
  enabled: false

datanodeGroups:
  - name: az-a
    replicas: 3
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-a
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-a
  - name: az-b
    replicas: 3
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-b
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-b

meta:
  configData: |
    selector = "load_based"

    [[plugins]]
    [plugins.env_affinity_selector]
    enable = true
    affinity_keys = ["REGION", "AZ"]
    fallback_selector = "error"
```

### 为每个可用区部署一个 frontend group

[Frontend group](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md) 直接设置 `AZ`，不依赖 Pod 拓扑标签。将上例中的 `frontend` 部分替换为以下配置：

```yaml
frontend:
  enabled: false

frontendGroups:
  - name: az-a
    replicas: 1
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-a
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-a
  - name: az-b
    replicas: 1
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-b
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-b
```

每个 frontend group 都有独立的 Service。请让各可用区的客户端连接本可用区 frontend group 的 Service。

### 验证 Region 放置

应用配置后，可以分别通过不同环境中的 frontend 创建表，并使用 `SHOW REGION` 检查新 Region 的放置位置。更多信息请参阅 [SHOW 语句的扩展](/reference/sql/show.md#show-语句的扩展)。

## 最佳实践

- 使用取值稳定且数量少的变量，例如 `REGION` 和 `AZ`。
- Region 必须留在匹配环境内时，使用 `fallback_selector = "error"`；优先保证建表成功时，使用 `"base_selector"`。
- 如果还需要在匹配环境内均衡负载，将 `selector` 设置为 `load_based`。
