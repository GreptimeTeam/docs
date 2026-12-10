---
keywords: [GreptimeDB 企业版, Kubernetes, 远程 Compaction, Compactor, Metasrv, Helm]
description: 在 Kubernetes 上部署 Compactor，启用 Metasrv 调度并通过自监控验证远程 Compaction。
---

# 在 Kubernetes 上部署 Compactor

本例为使用共享对象存储的[企业版集群](./installation.md)部署两个 Compactor。请将 `basic` 和 `mycluster` 分别替换为集群名称和命名空间。

## 启用远程调度

在集群 Helm values 的 `meta.configData` 和 `datanode.configData` 中分别追加以下配置，然后升级集群 release。如果使用 [Datanode 分组](./configure-datanode-groups.md)，请为提交任务的组添加该配置。

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

Datanode 通过已有的 Metasrv 客户端发现就绪的 leader，并通过 Scheduler 端口（默认 `10099`）向它提交任务。

## 安装 Compactor

单独安装名为 `workers` 的 Helm release 时，将以下内容加入 `workers.yaml`。在同一文件中配置 Compactor 镜像、许可证和对象存储。存储端点、bucket 或容器名、根路径应与 Datanode 一致。

```yaml
compactor:
  replicas: 2
  metasrvAddrs: ["basic-meta:3002"]
```

```shell
helm upgrade --install workers greptime/greptimedb-remote-compaction -n mycluster -f workers.yaml
kubectl -n mycluster rollout status deployment/workers-compactor
```

## 验证远程任务

选择一张建表时设置了 `WITH ('compaction.twcs.remote_compaction' = 'true')` 的 TWCS 表。该选项默认为 `false`，此时由 Datanode 在本地合并。

表中有 SST 可合并时，在 Metasrv 日志中找到 `Dispatched remote job`，再用同一个 job ID 核对 Compactor 的执行成功日志。

**可选：自监控。** 如需采集 Compactor 日志和指标，将 `compactor.monitoring.enabled` 设为 `true`，并将 `compactor.monitoring.existingVectorConfigMap` 设为 Datanode 的 Vector sidecar 挂载的 ConfigMap 名称。
