---
keywords: [灾难恢复, DR 解决方案, 备份与恢复, RTO, RPO, 单区域部署, Region Failover, 双活互备, 跨区域部署, 数据恢复]
description: 按需要应对的故障、RPO 和 RTO 选择 GreptimeDB 的灾难恢复（DR）方案，从单节点备份到跨区域集群。
---

# 灾难恢复

GreptimeDB 提供多种灾难恢复（DR）方案，从单节点备份到跨三个区域的集群。本页帮助你选择方案，并说明每种方案的部署要求。

<AnchorAlias id="解决方案比较" />

## 选择方案

先确定需要应对的故障，再比较 RPO、RTO 和成本。表中的 RPO 和 RTO 是各拓扑的设计目标。

| 方案 | 可应对的故障 | RPO | RTO | 成本 | 适用场景 |
| --- | --- | --- | --- | --- | --- |
| [Standalone 加备份](#greptimedb-standalone-的-dr-方案) | 单个节点 | 备份间隔 | 分钟到小时级 | 低 | 单节点的小型部署 |
| [Standalone 加 Remote WAL 和对象存储](#greptimedb-standalone-的-dr-方案) | 节点及其磁盘 | 0 | 分钟级 | 低到中 | 单节点部署，但主机损坏后数据仍需保留 |
| [单区域集群](#基于单集群单区域部署的-dr-解决方案) | 单个节点或可用区 | 0 | 秒到分钟级 | 中 | 大多数生产集群 |
| [双活互备](#基于双活互备的-dr-解决方案)（企业版） | 单个节点或站点 | 尚未复制的变更 | 取决于流量切换 | 低 | 中小规模或边缘端部署，无需分布式集群 |
| [跨区域集群](#基于单集群跨区域部署的-dr-解决方案) | 单个机房或区域 | 0 | 秒到分钟级 | 高 | 对可用性要求最高的中大型部署 |
| [备份与恢复](#基于备份恢复的-dr-解决方案) | 整个集群；备份存放在其他区域时，可应对区域故障 | 备份间隔 | 分钟到小时级 | 低 | 可以接受丢失一个备份间隔内的数据 |

以上方案都建议配合备份使用。误执行的 `DELETE` 或 `DROP TABLE` 同样会被复制，备份则保留了之前的状态。

## 基本概念

- **恢复点目标（RPO）**：业务能够接受丢失多久的最新数据。
- **恢复时间目标（RTO）**：业务能够接受服务中断多久。

![时间轴：RPO 对应灾难发生前丢失的数据，RTO 对应灾难发生后的停机时间](/dr-rto-rpo.zh.svg)

<AnchorAlias id="组件架构" />
<AnchorAlias id="greptimedb" />

## 需要保护的状态

Frontend、Datanode 和 Metasrv 节点都可以替换。恢复所依赖的状态保存在三个地方：

![计算节点可替换，需要保护的状态在对象存储、WAL 和元数据后端中](/dr-state.zh.svg)

| 状态 | 内容 | 保护方式 |
| --- | --- | --- |
| 数据文件 | 已 flush 的数据和索引 | 保存在对象存储中，不依赖节点。Amazon S3 等服务还可以把存储桶[复制到其他区域](https://docs.aws.amazon.com/zh_cn/AmazonS3/latest/userguide/replication.html) |
| 预写日志（WAL） | 已确认但尚未 flush 的写入 | 使用 [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md) 时，由 Kafka 保存多个副本。使用本地 WAL 时，只在单个节点的磁盘上 |
| 元数据 | 数据库、表结构，以及每个 [Region](/user-guide/concepts/key-concepts.md) 的位置 | 集群：高可用部署的 etcd、MySQL 或 PostgreSQL，并定期做[元数据快照](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)。Standalone：备份元数据目录 |

要实现 RPO 为 0，三者在故障后都必须可用，并且包含全部已确认的写入。如果要在区域故障时做到这一点，请使用同步写入多个区域的对象存储。S3 跨区域复制是异步的，刚 flush 的文件可能还没有到达另一个区域，而 Kafka 可能已经不再保留对应的 WAL。使用 `skip_wal` 写入的数据，flush 之后才受保护。

<AnchorAlias id="解决方案介绍" />

## 方案说明

### GreptimeDB Standalone 的 DR 方案

**使用本地存储。** WAL 和数据文件都在本地磁盘上时，通过备份恢复节点。可以使用 [Export/Import V2](./export-import-v2.md) 快照，或所在平台的磁盘快照，例如 [Amazon EBS 快照](https://docs.aws.amazon.com/zh_cn/prescriptive-guidance/latest/backup-recovery/backup-recovery-ec2-ebs.html)。

**使用 Remote WAL 和对象存储。** 写入的数据都保存在主机之外，节点及其磁盘损坏后仍可恢复：

![新主机导入元数据备份，从对象存储读取数据文件，并从 Kafka 回放 WAL](/dr-standalone-recovery.zh.svg)

Standalone 的元数据保存在本地磁盘的 `<data_home>/metadata` 目录，参见[存储位置](/user-guide/concepts/storage-location.md)。新主机只能恢复备份中已有的表，因此创建、修改或删除表之后，请重新[备份元数据](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)。

### 基于单集群单区域部署的 DR 解决方案

这是最常见的生产部署方式。集群位于一个区域内，分布在多个可用区（AZ）。一个 AZ 可以是一个机房，也可以是机房内相互隔离的一部分。

![集群分布在三个 AZ，Datanode 1 不可用后，Region Failover 在其他 AZ 的 Datanode 上重新打开它的 Region](/dr-single-region.zh.svg)

Datanode 故障后，Region Failover 会在其他 Datanode 上重新打开它的 Region。这些 Datanode 从对象存储读取数据文件，并从 Kafka 回放尚未 flush 的写入。Frontend 没有状态，其余 Metasrv 节点会重新选出 leader。

要达到表中的 RPO 和 RTO：

1. 使用[共享存储](/user-guide/deployments-administration/configuration/storage.md)和 [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md)，并启用 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md)（默认关闭）。
2. 将 Kafka broker 分布到各个 AZ。每个 WAL topic 设置三个副本，并设置 `min.insync.replicas = 2`，写入到达两个 broker 之后才会被确认。
3. 跨 AZ 部署高可用的元数据后端，参见[元数据管理](/user-guide/deployments-administration/manage-metadata/overview.md)。
4. 至少部署两个 Frontend 和两个 Metasrv，并为 Datanode 预留容量，使剩余的 AZ 能够承担全部负载。
5. 缩短 WAL 回放时间，参见 [Region Failover 的恢复用时](/user-guide/deployments-administration/manage-data/region-failover.md#region-failover-的恢复用时)。
6. 上线前做一次故障切换演练，测出实际的恢复时间。

完整的 Helm 示例和各类故障下的表现，参见[生产环境部署](/user-guide/deployments-administration/production-deployment.md)。

### 基于双活互备的 DR 解决方案

两个 Standalone 节点互为备份，适合中小规模或边缘端部署，无需搭建分布式集群。

![两个站点各有一个可读写的 Standalone 节点，双向异步复制，由外部组件切换流量](/dr-active-active.zh.svg)

两个节点都提供读写服务。某个节点或站点间的网络故障时，健康节点继续服务，把待同步的变更保留在本地存储，对端恢复后继续发送。把两个节点部署在不同区域，可以应对区域故障。

如果节点和它的本地存储同时丢失，尚未复制的变更也会丢失，因此需要监控复制延迟。恢复时间取决于切换流量的负载均衡、客户端驱动或服务发现。

双活互备是 GreptimeDB 企业版功能，参见[基于双活互备的 DR 解决方案](/enterprise/deployments-administration/disaster-recovery/dr-solution-based-on-active-active-failover.md)。

### 基于单集群跨区域部署的 DR 解决方案

一个集群跨越多个机房和区域。某个机房或区域不可用时，Region Failover 在其余机房重新打开它的 Region。

![三个区域的五个机房都提供读写服务，Remote WAL 和对象存储跨机房复制](/dr-5dc-serving-3-regions.zh.svg)

Kafka、对象存储和元数据后端也必须能够应对区域故障。Kafka 完成复制后写入才会被确认，因此区域之间的延迟会计入写入延迟。

四种布局各自可应对的故障和容量要求，参见[基于单集群跨区域部署的 DR 解决方案](./dr-solution-based-on-cross-region-deployment-in-single-cluster.md)。

<AnchorAlias id="备份与恢复" />

### 基于备份恢复的 DR 解决方案

定期把集群备份到其他区域的存储中。集群无法恢复时，用备份恢复出一个新集群。

![集群 1 定期把快照写入区域 B 的备份存储，用快照在区域 B 恢复出集群 2](/dr-backup-restore.zh.svg)

新建备份请使用 [Export/Import V2](./export-import-v2.md)。它生成可校验的快照，可以备份全部数据或指定时间范围的数据，任务中断后可以继续。恢复时间就是导入数据所需的时间，请通过恢复演练测出实际值。

## 参考资料

- [使用 Export/Import V2 导出和导入数据](./export-import-v2.md)
- [数据导出与导入](./back-up-&-restore-data.md)，用于处理旧工具创建的备份
- [元数据导出与导入](./back-up-&-restore-meta-data.md)
- [从元数据快照恢复集群](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md)
