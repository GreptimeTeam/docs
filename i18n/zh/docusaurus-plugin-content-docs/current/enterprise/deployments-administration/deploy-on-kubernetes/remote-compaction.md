---
keywords: [GreptimeDB 企业版, Kubernetes, 远程 Compaction, Compactor, Metasrv, Helm]
description: 在 Kubernetes 上部署 Compactor，启用 Metasrv 调度并通过自监控验证远程 Compaction。
---

# 在 Kubernetes 上部署 Compactor

Datanode 选出一个 Region 本次要合并的 SST，将任务提交给 Scheduler。Scheduler 选取已注册的 Compactor，由后者读写对象存储中的 SST。Metasrv 将执行结果转回发起任务的 Datanode，Datanode 随后更新 Region manifest。

以下示例使用 `mycluster` 命名空间中名为 `basic` 的[企业版集群](./installation.md)，各组件共享对象存储。企业版镜像需要支持通过 Metasrv 发现 Scheduler，remote-compaction chart 需要支持 `scheduler.mode: metasrv`（[helm-charts #473](https://github.com/GreptimeTeam/helm-charts/pull/473)）。可以用 `helm show values greptime/greptimedb-remote-compaction` 查看 Helm 仓库中可安装版本的配置项。

## 配置 Metasrv 和 Datanode

在现有 Metasrv 配置中追加以下插件（集群 Helm values 中的 `meta.configData`），保留已有插件和其他设置：

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
start_local_scheduler = true
bind_addr = "0.0.0.0:10099"
server_addr = "__SCHEDULER_POD_IP__:10099"
metasrv_addrs = ["basic-meta:3002"]
```

客户端通过现有的 `basic-meta` Service 发现 Metasrv。每个 Scheduler 应注册自身 Pod 的 IP 和 10099 端口，Datanode 要能直接访问该地址。Metasrv follower 也可以派发任务。

在集群的 Helm values 中设置以下启动命令。它在 Pod 启动时将 Operator 注入的 `POD_IP` 写入当前 Pod 的配置。示例要求镜像包含 `/bin/sh`、`sed` 和 `TARGET_BIN` 指定的企业版可执行文件（默认 `greptime`）。保留 Operator 生成的 `args`，这样原有的许可证等启动参数也会传给 Metasrv。

```yaml
meta:
  podTemplate:
    main:
      command:
        - /bin/sh
        - -ec
        - |
          umask 077
          host=${POD_IP:?}
          case "$host" in *:*) host="[$host]";; esac
          sed "s/__SCHEDULER_POD_IP__/$host/g" /etc/greptimedb/config.toml > /tmp/metasrv.toml
          for arg do
            shift
            case "$arg" in
              /etc/greptimedb/config.toml) arg=/tmp/metasrv.toml;;
              --config-file=/etc/greptimedb/config.toml) arg=--config-file=/tmp/metasrv.toml;;
            esac
            set -- "$@" "$arg"
          done
          exec "${TARGET_BIN:-greptime}" "$@"
        - --
```

更新集群后，在各 Metasrv Pod 的日志中查找 `Remote job Scheduler is advertising`，确认其中是当前 Pod 的 IP 和端口。

在 Datanode 的现有配置中追加以下插件（`datanode.configData`，或相应的 [Datanode 组](./configure-datanode-groups.md)配置）。Datanode 会复用已有的 Meta 客户端地址：

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

## 安装 Compactor

将以下内容保存为 `remote-compaction.yaml`。本例将 Compactor 单独安装为名为 `workers` 的 Helm release，数据库的 Meta Service 是 `basic-meta:3002`。如果集群 chart 已依赖支持该模式的子 chart，可将这些值放在 `greptimedb-remote-compaction` 下并在那里设置 `enabled: true`。同一 release 下省略 `metasrvAddrs` 即可自动推导出 `<release>-meta:3002`。

```yaml
scheduler:
  mode: metasrv
compactor:
  replicas: 2
  metasrvAddrs: ["basic-meta:3002"]
  monitoring:
    enabled: true
    existingVectorConfigMap: vector-config
```

在 `compactor-site.yaml` 中配置企业版 Compactor 镜像、许可证挂载和对象存储。bucket 或容器名、根路径和 endpoint 应与 Datanode 一致，Compactor 需要有权访问相同的文件。Scheduler 必须能够访问各 Compactor 公布的 gRPC 地址（默认端口 19071）。

启用集群自监控时，将 `existingVectorConfigMap` 设为同一命名空间中 Datanode 的 Vector sidecar 已挂载的 ConfigMap 名称。如果集群使用定制的 Vector 镜像，Compactor 也使用该镜像。sidecar 读取 Compactor 日志，并从内部 HTTP 端口 4000 采集指标。

```shell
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

分多批写入时间范围重叠的数据，每批执行一次 `ADMIN FLUSH_TABLE('remote_compaction_probe')`。生成多个 SST 后，执行 `ADMIN COMPACT_TABLE('remote_compaction_probe')`。在**自监控数据库**中查询已完成的任务和执行槽位：

```sql
SELECT pod, timestamp, message FROM _gt_logs
WHERE namespace = 'mycluster'
  AND role = 'compactor'
  AND message LIKE 'Execute the compaction job%successfully'
ORDER BY timestamp DESC LIMIT 5;

SELECT pod, max(greptime_value) AS slots
FROM greptime_compactor_max_background_jobs
WHERE namespace = 'mycluster' AND greptime_timestamp > now() - INTERVAL '5 minutes'
GROUP BY pod;
```

用同一个 job ID 对照 Compactor 成功日志和 Metasrv 的 `Dispatched remote job` 日志，并在业务数据库中核对合并后的行数。如果能查到槽位但没有任务完成记录，先检查表选项、Datanode 是否选出了文件，再核对 Scheduler 和 Compactor 注册的地址是否可达。

## 监控远程 Compaction

在集群指标面板中展开 **Remote Compactor**。使用这些面板时，需确认 Dashboard 包含相应面板、组件版本能够导出对应指标。面板没有数据时，先检查该组件的 `/metrics` 端点和自监控采集配置。

- **Datanode Dispatch Rate** 和 **Datanode Dispatch P95** 按 RPC 结果展示各 Datanode 提交任务的速率和耗时（`greptime_datanode_remote_compaction_create_job_seconds`）。
- **Scheduler Dispatch Results** 显示 Compactor 是否已接收任务（`greptime_remote_job_scheduler_dispatch_total`）。失败原因包括没有可用的 Compactor（`no_compactor`）、查询注册信息失败（`registry_error`）、连接失败（`connect_error`）和提交任务失败（`execute_error`）。派发变慢时，在 **Scheduler Stage P95** 中对比查找 Compactor（`find_compactor`）和提交任务（`execute_job`）的耗时。这两组指标由运行 Scheduler 的进程导出。按本文部署时，从 Metasrv Pod 采集。
- **Compactor Queue Wait P95** 统计 Compactor 本地排队耗时。Compactor 打开 Region 后将任务加入队列，从入队计时，到任务开始执行为止。**Compactor Job Stage P95** 分别展示打开 Region（`open_region`）、合并 SST（`merge`）和回传结果（`notify_result`）的耗时。

展开 **Flush and Compaction**，查看 **Datanode Published Remote L0 Input Rows**、**Datanode Published Remote L0 Input Files** 和 **Datanode Published Remote L0 Input Bytes**，分别对应每秒消费的 L0 行数、文件数和字节数。各 Datanode 发布合并结果后更新这些计数。

在日志面板中用搜索框查找 job ID。查看任务提交时选择角色 `datanode`，查看调度派发时选择 `meta`，查看执行过程时选择 `compactor`。
