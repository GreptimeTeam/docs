---
keywords: [GreptimeDB 企业版, Kubernetes, 远程 Compaction, Compactor, Metasrv, Helm]
description: 在 Kubernetes 上部署 Compactor，启用 Metasrv 调度并通过自监控验证远程 Compaction。
---

# 在 Kubernetes 上部署 Compactor

Datanode 选出一个 Region 本次要合并的 SST，将任务提交给 Scheduler。Scheduler 选取已注册的 Compactor，由后者读写对象存储中的 SST。Metasrv 将执行结果转回发起任务的 Datanode，Datanode 随后更新 Region manifest。

以下示例使用 `mycluster` 命名空间中名为 `basic` 的[企业版集群](./installation.md)，各组件共享对象存储。企业版镜像需要支持通过 Metasrv 发现 Scheduler，remote-compaction chart 需要包含通过 Metasrv 发现 Scheduler 的改动（[helm-charts #473](https://github.com/GreptimeTeam/helm-charts/pull/473)）。

## 配置 Metasrv 和 Datanode

在现有 Metasrv 配置中追加以下插件（集群 Helm values 中的 `meta.configData`），保留已有插件和其他设置：

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
start_local_scheduler = true
bind_addr = "0.0.0.0:10099"
```

企业版镜像需支持从 Metasrv 通告的 gRPC 地址获取 Scheduler 主机地址。Datanode 必须能够通过该地址的 10099 端口访问对应的 Metasrv Pod。

在 Datanode 的现有配置中追加以下插件（`datanode.configData`，或相应的 [Datanode 组](./configure-datanode-groups.md)配置）。Datanode 复用 Operator 注入的 Meta 客户端地址：

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

## 安装 Compactor

将以下内容保存为 `remote-compaction.yaml`。本例将 Compactor 单独安装为名为 `workers` 的 Helm release，数据库的 Meta Service 是 `basic-meta:3002`。如果集群 chart 已依赖支持该模式的子 chart，可将这些值放在 `greptimedb-remote-compaction` 下并在那里设置 `enabled: true`。同一 release 下省略 `metasrvAddrs` 即可自动推导出 `<release>-meta:3002`。

```yaml
compactor:
  replicas: 2
  metasrvAddrs: ["basic-meta:3002"]
```

在 `compactor-site.yaml` 中配置企业版 Compactor 镜像、许可证挂载和对象存储。bucket 或容器名、根路径和 endpoint 应与 Datanode 一致，Compactor 需要有权访问相同的文件。Scheduler 必须能够访问各 Compactor 公布的 gRPC 地址（默认端口 19071）。

如果已启用集群自监控，先查看 Datanode 的 Vector sidecar 挂载的配置卷，再从输出的 `Volumes` 中找到该卷对应的 ConfigMap 名称：

```shell
kubectl -n mycluster describe pod basic-datanode-0
```

在 `remote-compaction.yaml` 中的 `compactor` 下添加以下配置，将占位符替换为查到的名称：

```yaml
  monitoring:
    enabled: true
    existingVectorConfigMap: <vector-configmap-name>
```

先渲染 chart，确认 Compactor 的启动参数包含 `--metasrv-addrs=basic-meta:3002`，再安装：

```shell
helm template workers greptime/greptimedb-remote-compaction \
  -n mycluster -f compactor-site.yaml -f remote-compaction.yaml | grep -- --metasrv-addrs
helm upgrade --install workers greptime/greptimedb-remote-compaction \
  -n mycluster -f compactor-site.yaml -f remote-compaction.yaml
kubectl -n mycluster rollout status deployment/workers-compactor
```

## 验证远程执行

创建测试表时启用远程 Compaction：

```sql
CREATE TABLE remote_compaction_probe (
  ts TIMESTAMP(3) TIME INDEX,
  v BIGINT
) WITH (
  'compaction.type' = 'twcs',
  'compaction.twcs.remote_compaction' = 'true'
);
```

分多批写入时间范围重叠的数据，每批执行一次 `ADMIN FLUSH_TABLE('remote_compaction_probe')`。生成多个 SST 后，执行 `ADMIN COMPACT_TABLE('remote_compaction_probe')`。对比合并前后的表行数，再用同一个 job ID 核对 Metasrv 的 `Dispatched remote job` 日志和 Compactor 的执行成功日志。

启用集群自监控后，可在 Grafana 集群面板的 **Remote Compactor** 行查看派发和执行情况。
