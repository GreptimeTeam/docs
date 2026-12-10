---
keywords: [GreptimeDB 企业版, Kubernetes, 远程 Compaction, Compactor, Metasrv, Helm]
description: 在 Kubernetes 上部署 Compactor，启用 Metasrv 调度，并验证远程 Compaction。
---

# 在 Kubernetes 上部署 Compactor

本例为使用共享对象存储的[企业版集群](./installation.md)部署 Compactor。请将 `basic` 和 `mycluster` 分别替换为集群名称和命名空间。

## 启用远程调度

在集群 Helm values 的 `meta.configData` 和 `datanode.configData` 中追加以下配置，然后升级集群。Metasrv leader 默认在 `10099` 端口提供 Scheduler，Datanode 通过已有的 Meta client 发现 Scheduler 并提交任务。如果使用 [Datanode 分组](./configure-datanode-groups.md)，请为每个需要提交远程 Compaction 任务的组添加此配置。

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

## 安装 Compactor

在 `workers.yaml` 中配置 Compactor 镜像，并使用与 Datanode 相同的对象存储 endpoint、bucket（或 container）和根路径。以下示例挂载[企业版 Dashboard 配置示例](./installation.md#部署-enterprise-dashboard)中引用的许可证 Secret `greptimedb-license`。请使用 Compactor 所在命名空间中的 Secret 名称，并将 `<license-key>` 替换为其中保存许可证的键名。

```yaml
compactor:
  replicas: 2
  volumes:
    - name: license
      secret:
        secretName: greptimedb-license
        items:
          - key: <license-key>
            path: current
  volumeMounts:
    - name: license
      mountPath: /greptime/license
      readOnly: true
```

从 Greptime Helm 仓库安装名为 `workers` 的独立 release：

```shell
helm repo add greptime https://greptimeteam.github.io/helm-charts/
helm repo update greptime

cluster=basic
helm upgrade --install workers greptime/greptimedb-remote-compaction --version 0.3.0 -n mycluster \
  -f workers.yaml --set-string "compactor.metasrvAddrs[0]=${cluster}-meta:3002"
kubectl -n mycluster rollout status deployment/workers-compactor
```

## 验证远程任务

创建一张启用远程 Compaction 的 TWCS 表。默认情况下，Datanode 在本地执行 Compaction。

```sql
CREATE TABLE remote_compaction_probe (
  ts TIMESTAMP(3) TIME INDEX,
  v BIGINT
) WITH (
  'compaction.type' = 'twcs',
  'compaction.twcs.remote_compaction' = 'true'
);
```

分批写入数据，每批写入后执行 `ADMIN FLUSH_TABLE('remote_compaction_probe')` 生成 SST。最后执行 `ADMIN COMPACT_TABLE('remote_compaction_probe')`。在 Metasrv 日志中找到 `Dispatched remote job <job-id> to <compactor>`，再到 Compactor 日志中查找带有同一任务 ID 的 `Execute the compaction job '<job-id>' for region '<region-id>' successfully`。

**可选监控。** 如果集群已启用自监控，将 `compactor.monitoring.enabled` 设为 `true`，并将 `compactor.monitoring.existingVectorConfigMap` 设为 Datanode 的 Vector Sidecar 实际挂载的 ConfigMap 名称。
