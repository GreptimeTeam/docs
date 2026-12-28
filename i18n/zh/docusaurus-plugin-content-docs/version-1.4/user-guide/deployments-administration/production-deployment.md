---
keywords: [生产部署, 高可用, Helm 配置, 对象存储, Remote WAL, 故障恢复, 上线检查清单]
description: 选择 GreptimeDB 的生产拓扑，使用完整的 Helm 配置示例部署高可用集群，了解各类故障下的行为，并完成上线检查。
---

# 生产环境部署

本文介绍如何把 GreptimeDB 部署到生产环境：选择拓扑，使用 Helm 部署，了解各类故障的影响，并完成上线检查清单。

## 选择拓扑

两种拓扑运行同一套引擎。从单机版迁移到集群时，表结构、SQL、PromQL 和写入协议都保持不变。

| 拓扑 | 适用场景 | 节点故障后的恢复方式 |
| --- | --- | --- |
| 单机版 + 持久卷 | 单个节点可以承载写入和查询负载，并且允许服务在 Pod 或主机重启期间中断 | 进程在能够挂载该卷的节点上重启，并回放本地 WAL |
| 集群 + 对象存储 + Remote WAL | 节点或可用区故障时服务需要保持可用，或者负载超出单个节点的能力 | Metasrv 在其他 Datanode 上打开受影响的 Region，从对象存储读取数据文件，并从 Kafka 回放未 flush 的写入 |

集群采用存算分离架构：数据文件在对象存储中，未 flush 的写入在 Kafka 中，元数据在 etcd、MySQL 或 PostgreSQL 中。Datanode 只保存缓存和 memtable，因此更换或增加 Datanode 时不需要拷贝数据文件。

## 部署单机版

添加 GreptimeDB 的 Helm 仓库。如果之前已经添加，更新仓库索引，以便获取本页使用的 Chart 版本：

```bash
helm repo add greptime https://greptimeteam.github.io/helm-charts/
helm repo update
```

准备用户文件并存入 Secret。[文件格式](/user-guide/deployments-administration/authentication/static.md#单机模式)为每行一个 `user:permission=password`。

```bash
kubectl create namespace greptimedb
kubectl -n greptimedb create secret generic greptimedb-users --from-file=passwd
```

将以下内容保存为 `standalone-values.yaml`：

```yaml
image:
  tag: "VAR::greptimedbVersion"

resources:
  requests:
    cpu: "4"
    memory: 16Gi
  limits:
    memory: 16Gi

persistence:
  size: 200Gi
  storageClass: gp3

auth:
  enabled: true
  existingSecretName: greptimedb-users

configToml: |
  mode = 'standalone'
  [wal]
  provider = "raft_engine"
  sync_write = true
```

设置 `sync_write = true` 后，GreptimeDB 在 fsync 完成后才确认写入，已确认的写入在节点突然故障后仍然保留。默认值 `false` 表示每 5 秒 fsync 一次 WAL：进程崩溃不会丢失已确认的写入，节点突然故障可能丢失上次 fsync 之后的写入。

```bash
helm upgrade --install greptimedb greptime/greptimedb-standalone \
  --version 1.3.6 \
  --namespace greptimedb \
  --values standalone-values.yaml
```

如需把数据文件放到对象存储，在同一文件中设置 `objectStorage`。WAL 和元数据仍然保存在持久卷上。

## 部署集群

下面的示例是一个高可用集群，部署在单个地域的三个可用区：

| 组件 | 副本数 | 状态存放位置 |
| --- | --- | --- |
| Metasrv | 3，一个 leader、两个备用节点 | 元数据库 |
| Frontend | 3 | 无状态 |
| Datanode | 3 | 数据文件在对象存储，未 flush 的写入在 Kafka，本地缓存在磁盘卷 |

### 准备依赖

- **Kubernetes**：已安装 [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md)。
- **Prometheus Operator**：示例中的 `prometheusMonitor.enabled: true` 需要它，GreptimeDB Operator 会据此创建 `PodMonitor` 资源。缺少 `PodMonitor` CRD 时，集群会停留在 `Error` 状态，不会创建任何 Pod。如果用其他方式采集指标，将该值设为 `false`。
- **对象存储**：与集群在同一地域。为 bucket 开启版本控制或同类保护，因为从 bucket 中删除的数据文件无法由 GreptimeDB 重建。
- **Kafka**：至少三个 broker，分布在三个可用区。参见[权限和 topic 设置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#kafka-topic-与权限要求)。
- **MySQL 或 PostgreSQL**：用于存储元数据，需要支持跨可用区故障切换和自动备份。各后端的比较参见[元数据存储](/user-guide/deployments-administration/manage-metadata/overview.md)。

首次部署前确定 WAL 类型。已有集群更换 WAL provider 需要重新部署集群。

### 创建 Secret

```bash
kubectl create namespace greptimedb

# 数据库用户，每行一个 user:permission=password
kubectl -n greptimedb create secret generic greptimedb-users --from-file=passwd

# MySQL 和 PostgreSQL 使用的证书
kubectl -n greptimedb create secret tls greptimedb-tls --cert=tls.crt --key=tls.key

# 凭证文件，每个文件只包含一个值，末尾不带换行符
kubectl -n greptimedb create secret generic greptimedb-meta-db \
  --from-file=username --from-file=password
kubectl -n greptimedb create secret generic greptimedb-s3 \
  --from-file=access-key-id --from-file=secret-access-key
```

在 AWS 上可以使用 [IAM Roles for Service Accounts](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#使用-iam-roles-for-service-accountsirsa访问-s3)，此时不需要创建 `greptimedb-s3`，也不需要设置 `objectStorage.credentials`。

### 编写 Helm 配置

将以下内容保存为 `values.yaml`，并替换镜像版本、StorageClass、bucket 和各项地址。affinity 中的标签包含 release 名称 `mycluster`。

```yaml
image:
  registry: docker.io
  repository: greptime/greptimedb
  tag: "VAR::greptimedbVersion"

auth:
  enabled: true
  existingSecretName: greptimedb-users

meta:
  replicas: 3
  enableRegionFailover: true
  backendStorage:
    mysql:
      host: mysql.example.internal
      port: 3306
      database: greptimedb_meta
      table: greptime_metakv
      credentials:
        existingSecretName: greptimedb-meta-db
  configData: |
    [wal]
    provider = "kafka"
    replication_factor = 3
  podTemplate:
    main:
      resources:
        requests:
          cpu: "1"
          memory: 2Gi
        limits:
          memory: 2Gi
    affinity:
      podAntiAffinity:
        preferredDuringSchedulingIgnoredDuringExecution:
          - weight: 100
            podAffinityTerm:
              topologyKey: topology.kubernetes.io/zone
              labelSelector:
                matchLabels:
                  app.greptime.io/component: mycluster-meta

frontend:
  replicas: 3
  tls:
    secretName: greptimedb-tls
  podTemplate:
    main:
      resources:
        requests:
          cpu: "4"
          memory: 8Gi
        limits:
          memory: 8Gi
    affinity:
      podAntiAffinity:
        preferredDuringSchedulingIgnoredDuringExecution:
          - weight: 100
            podAffinityTerm:
              topologyKey: topology.kubernetes.io/zone
              labelSelector:
                matchLabels:
                  app.greptime.io/component: mycluster-frontend

datanode:
  replicas: 3
  podTemplate:
    main:
      resources:
        requests:
          cpu: "8"
          memory: 32Gi
        limits:
          memory: 32Gi
    affinity:
      podAntiAffinity:
        requiredDuringSchedulingIgnoredDuringExecution:
          - topologyKey: kubernetes.io/hostname
            labelSelector:
              matchLabels:
                app.greptime.io/component: mycluster-datanode
        preferredDuringSchedulingIgnoredDuringExecution:
          - weight: 100
            podAffinityTerm:
              topologyKey: topology.kubernetes.io/zone
              labelSelector:
                matchLabels:
                  app.greptime.io/component: mycluster-datanode
  storage:
    storageClassName: gp3
    storageSize: 50Gi
    storageRetainPolicy: Retain

# 使用 Flow 时设为 true 并设置副本数
flownode:
  enabled: false

objectStorage:
  credentials:
    existingSecretName: greptimedb-s3
  s3:
    bucket: my-greptimedb-bucket
    region: us-west-2
    root: mycluster
  cache:
    cacheCapacity: 200GiB
    fs:
      name: object-storage-cache
      storageClassName: gp3
      storageSize: 250Gi
      mountPath: /cache

remoteWal:
  enabled: true
  kafka:
    brokerEndpoints:
      - kafka.kafka.svc.cluster.local:9092

prometheusMonitor:
  enabled: true
  interval: 30s
  labels:
    release: prometheus
```

| 配置 | 说明 |
| --- | --- |
| `*.podTemplate.main.resources` | 按[容量规划](/user-guide/deployments-administration/capacity-plan.md)确定 CPU 和内存。每个组件都要设置内存 limit，GreptimeDB 根据它计算各项按百分比配置的内存上限 |
| `datanode.replicas` | 一个节点或可用区不可用时，其余 Datanode 需要能够承载全部 Region |
| `datanode.storage` | 存放日志和工作文件，数据文件在对象存储中 |
| `objectStorage.cache` | 数据文件和索引的本地缓存，按高频查询读取的数据量设置 |
| `replication_factor` | 每个 WAL topic 在 Kafka 中的副本数。设为 `3` 时，丢失一个 broker 后 WAL 仍然可读 |
| `enableRegionFailover` | Datanode 故障后在其他 Datanode 上重新打开 Region，要求使用共享存储和[支持的 WAL](/user-guide/deployments-administration/manage-data/region-failover.md) |

其他厂商的对象存储、Kafka 的 SASL 和 TLS，以及使用 PostgreSQL 或 etcd 存储元数据的配置，参见[常见 Helm Chart 配置项](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md)。

### 安装集群

按[部署单机版](#部署单机版)中的命令添加或更新 Helm 仓库。

先检查渲染结果，再安装 Chart。本示例使用的 Chart 版本为 `1.3.11`。

```bash
helm template mycluster greptime/greptimedb-cluster \
  --version 1.3.11 \
  --namespace greptimedb \
  --values values.yaml

helm upgrade --install mycluster greptime/greptimedb-cluster \
  --version 1.3.11 \
  --namespace greptimedb \
  --values values.yaml
```

等待集群状态变为 `Running`：

```bash
kubectl -n greptimedb get greptimedbclusters.greptime.io mycluster
```

### 限制主动驱逐

为每个组件创建 PodDisruptionBudget，使排空节点时每次只驱逐该组件的一个 Pod：

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: mycluster-datanode
  namespace: greptimedb
spec:
  maxUnavailable: 1
  selector:
    matchLabels:
      app.greptime.io/component: mycluster-datanode
```

另外两个组件分别使用 `mycluster-frontend` 和 `mycluster-meta`。

## 扩缩容

修改 `values.yaml` 中的 `replicas`，并使用相同的 `helm upgrade` 命令应用。Frontend 无状态，可以随时扩容或缩容。

**增加 Datanode。** Metasrv 为新表分配 Region 时会用到新的 Datanode，已有的 Region 仍留在原来的节点。如需让已有的表使用新节点，将 [Region 迁移](/user-guide/deployments-administration/manage-data/region-migration.md)过去。如果表的 Region 数量少于 Datanode 数量，先[拆分分区](/user-guide/deployments-administration/manage-data/repartition.md)。

**减少 Datanode。** Kubernetes 先移除编号最大的 Pod，Pod 名称中的编号就是 Datanode ID，例如 `mycluster-datanode-3` 对应 Datanode `3`。

1. [排空](/user-guide/deployments-administration/maintenance/drain-datanode.md)编号最大的 Datanode，并确认其上没有 leader Region。
2. 将 `datanode.replicas` 减一，然后应用配置。
3. 需要移除多个 Datanode 时，逐个重复以上步骤。

排空后的 Datanode 保持不可调度状态，移除后再加回来也不会改变。重新加入后，需要[恢复调度](/user-guide/deployments-administration/maintenance/drain-datanode.md#恢复调度)。

## 选择 WAL 的持久性

| WAL | 故障后保留的数据 | 条件和配置 |
| --- | --- | --- |
| Remote WAL（Kafka） | 任意 Datanode 及其磁盘丢失后，已确认的写入仍然保留 | 设置 `replication_factor = 3`，WAL topic 的保留时间要长于数据 flush 所需的时间。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md) |
| 持久卷上的本地 WAL | 进程崩溃、Pod 重启或重新调度并挂载回原卷后，已确认的写入仍然保留 | 如需覆盖节点突然故障，设置 `sync_write = true`。参见 [Local WAL](/user-guide/deployments-administration/wal/local-wal.md) |

如果集群需要在节点或可用区故障后直接恢复，而不等待故障节点或磁盘卷，请使用 Remote WAL。

## 保护访问入口

示例配置启用了鉴权，并为 MySQL 和 PostgreSQL 客户端提供 TLS。接受来自 Kubernetes 集群外部的连接之前，按照[安全](/user-guide/deployments-administration/security.md)完成以下配置：

- 在 Frontend Service 前的负载均衡器或 Ingress 上终止 HTTPS。
- 确定是否允许明文连接。`frontend.tls` 同时接受 TLS 和明文连接。
- 使用 NetworkPolicy 限制集群内部端口的访问来源。

## 组件故障时的行为

下表描述上述示例集群的行为。请求到达故障组件时会返回错误，直到流量切换到其他副本，因此客户端需要配置带退避的重试。

在三可用区的 Kubernetes 集群上用 GreptimeDB v1.3.3 和小数据量测试该拓扑，停掉一个可用区后，各分区的写入中断了 16～37 秒，failover 完成后所有已确认的写入均可读取。需要回放的 WAL 越多，failover 耗时越长。

| 故障 | 继续工作的部分和保留的数据 | 需要准备 |
| --- | --- | --- |
| Frontend 进程或 Pod | 其他 Frontend 继续处理请求。Frontend 不保存数据 | 至少两个副本，前面使用 Service 或负载均衡器 |
| Datanode 进程或 Pod | 其他 Datanode 上的 Region 继续服务。已 flush 的数据在对象存储中，未 flush 的写入从 Kafka 回放。受影响的 Region 重新打开之前，访问它们的请求会失败 | `enableRegionFailover: true`，或等待 Pod 重启 |
| Metasrv leader | 备用节点接任 leader 期间，读写继续 | 至少两个副本；兼顾升级和可用区故障时使用三个 |
| 节点 | 与该节点上各 Pod 的故障相同。Datanode 的本地缓存会从对象存储重新加载 | 按主机设置反亲和，其他节点留有余量 |
| 可用区 | failover 完成后，其他可用区承载全部 Region | Kafka、元数据存储和对象存储在一个可用区不可用时仍能服务，其他可用区有足够的 Datanode |
| 全部 Metasrv 或元数据存储不可用 | 数据文件和 WAL 不受影响。租约无法续期时，各 Region 在当前租约到期后停止接受写入，租约时长默认为 10 秒。如果 Frontend 已缓存表的元数据，对这些表的查询可以持续到缓存过期。其他查询和 DDL 语句会失败，直到服务恢复 | 跨可用区的元数据库，以及针对 Metasrv 心跳的告警 |
| 元数据丢失 | 数据文件和 WAL 仍然保留，可以从元数据快照重建集群 | 定期[备份元数据](/user-guide/deployments-administration/manage-metadata/restore-backup.md)，熟悉[集群恢复流程](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md) |
| 对象存储不可用 | 写入由 WAL 和 memtable 承接并正常确认，查询缓存中或未 flush 的数据不受影响，读取其他文件的查询会失败。对象存储恢复后 flush 会继续。写缓冲区写满后，写入先阻塞，再被拒绝 | 针对对象存储错误和 flush 失败的告警 |
| 对象存储中的数据被删除 | 未 flush 的写入仍在 Kafka 中，被删除的数据文件需要从备份恢复 | bucket 版本控制，以及存放在其他位置的[数据备份](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md) |
| Kafka 不可用 | 查询继续，已确认的写入仍然保留。新写入会等待，Kafka 恢复后完成，或者超时 | 三个 broker 分布在三个可用区。超时的写入仍可能已经生效，向 append-only 表重试可能写入重复行 |
| Kafka 中的 WAL 数据丢失 | 已 flush 的数据在对象存储中，未 flush 的写入丢失 | `replication_factor = 3`，保留时间长于 flush 间隔 |

维护模式关闭时，Region failover 才会启动。failover 耗时的估算和缩短方法参见 [Region Failover 的恢复用时](/user-guide/deployments-administration/manage-data/region-failover.md#region-failover-的恢复用时)。整个地域或集群丢失后的恢复方案参见[灾难恢复](/user-guide/deployments-administration/disaster-recovery/overview.md)。

## 上线检查清单

**容量**

- [ ] 计算、内存、缓存和存储已按实际数据估算，参见[容量规划](/user-guide/deployments-administration/capacity-plan.md)。
- [ ] 大表已分区，参见[表分片](/user-guide/deployments-administration/manage-data/table-sharding.md)。
- [ ] 每张表或每个数据库都设置了符合业务要求的保留时间（TTL）。

**可用性**

- [ ] Metasrv、Frontend 和 Datanode 都至少有两个副本，并且位于不同节点。
- [ ] Kafka topic 有三个副本，保留时间覆盖未 flush 的数据。
- [ ] 元数据库支持跨可用区故障切换。
- [ ] 已逐个组件删除一个 Pod，确认读写能够恢复。

**安全**

- [ ] 已启用鉴权，每个应用使用独立用户，并只授予所需的最小[权限模式](/user-guide/deployments-administration/authentication/static.md#权限模式)。
- [ ] 外部流量使用 TLS，内部端口仅对可信网络开放，参见[安全](/user-guide/deployments-administration/security.md)。

**备份与恢复**

- [ ] 定期生成元数据快照，并存放在元数据库之外。
- [ ] 定期备份数据，并存放在其他位置。
- [ ] 已在独立集群中完成一次元数据和数据的恢复，并记录耗时。

**可观测性**

- [ ] 已采集所有组件的指标，参见[监控](/user-guide/deployments-administration/monitoring/overview.md)。
- [ ] 已加载[告警规则](/user-guide/deployments-administration/monitoring/alerts.md)，值班人员能够收到告警。
- [ ] 已开启[慢查询日志](/user-guide/deployments-administration/monitoring/slow-query.md)。

**运维**

- [ ] 团队了解[升级步骤](/user-guide/deployments-administration/upgrade-procedure.md)和回滚条件。
- [ ] 运维手册中包含[故障排查](/user-guide/deployments-administration/troubleshooting.md)的链接。
