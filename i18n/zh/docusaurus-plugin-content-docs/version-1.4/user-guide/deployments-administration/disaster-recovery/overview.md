---
keywords: [灾难恢复, DR 解决方案, 备份与恢复, RTO, RPO, 组件架构, 单区域部署, Region Failover, 双活互备, 跨区域部署, 数据恢复]
description: 介绍 GreptimeDB 的灾难恢复（DR）解决方案，包括基本概念、组件架构、单集群单区域部署等不同的 DR 解决方案及其比较。
---

# 灾难恢复

GreptimeDB 是面向容灾设计的分布式数据库，提供多种灾难恢复（DR）解决方案，从单节点备份到跨三个区域的集群。

本文档包括以下内容：
* DR 中的基本概念
* GreptimeDB 中备份与恢复（BR）的部署架构。
* GreptimeDB 的 DR 解决方案，以及每种方案应对的故障。
* DR 解决方案的比较。

## 基本概念

* **恢复时间目标（RTO）**：指灾难发生后业务流程可以停止的最长时间，而不会对业务产生负面影响。
* **恢复点目标（RPO）**：指自上一个数据恢复点以来可接受的最大时间量，决定了上一个恢复点和服务中断之间可接受的数据丢失量。

下图说明了这两个概念：

![RTO-RPO-explain](/RTO-RPO-explain.svg)

* **预写式日志（WAL）**：持久记录每个数据修改，以确保数据的完整性和一致性。

GreptimeDB 存储引擎是一个典型的 [LSM 树](https://en.wikipedia.org/wiki/Log-structured_merge-tree)：

![LSM-tree-explain](/LSM-tree-explain.svg)

写入的数据首先持久化到 WAL，然后应用到内存中的 Memtable。
在特定条件下（例如超过内存阈值时），
Memtable 将被刷新并持久化为 SSTable。
因此，WAL 和 SSTable 的备份恢复是 GreptimeDB 灾难恢复的关键。

* **Region**：表的连续段，也可以被视为某些关系数据库中的分区。请阅读[表分片](/contributor-guide/frontend/table-sharding.md#region)以获取更多详细信息。

## 组件架构

### GreptimeDB

在深入了解具体的解决方案之前，让我们从灾难恢复的角度看一下 GreptimeDB 组件的架构：

![Component-architecture](/Component-architecture.svg)

GreptimeDB 基于存储计算分离的云原生架构设计：

* **Frontend**：数据插入和查询的服务层，将请求转发到 Datanode 并处理和合并 Datanode 的响应。
* **Datanode**：GreptimeDB 的存储层，是一个 LSM 存储引擎。Region 是在 Datanode 中存储和调度数据的基本单元。Region 是一个表分区，是一组数据行的集合。Region 中的数据保存在对象存储中（例如 AWS S3）。未刷新的 Memtable 数据被写入 WAL，并可以在灾难发生时恢复。
* **WAL**：持久化内存中未刷新的 Memtable 数据。当 Memtable 被刷新到 SSTable 文件时，WAL 将被截断。它可以是基于本地磁盘的（本地 WAL）或基于 Kafka 集群的（远程 WAL）。
* **对象存储**：持久化 SSTable 数据和索引。

GreptimeDB 将数据存储在对象存储（如 [AWS S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DataDurability.html)）或兼容的服务中，这些服务在年度范围内提供了 99.999999999％ 的持久性和 99.99％ 的可用性。像 S3 这样的服务提供了[单区域或跨区域的复制](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication.html)，天然具备灾难恢复能力。

同时，WAL 组件是可插拔的，例如使用 Kafka 作为 WAL 服务以提供成熟的[灾难恢复解决方案](https://www.confluent.io/blog/disaster-recovery-multi-datacenter-apache-kafka-deployments/)。

### 备份与恢复

![BR-explain](/BR-explain.svg)

备份与恢复（BR）工具可以备份数据库的全部数据，也可以只备份指定时间范围的数据。新建备份请使用 [Export/Import V2](./export-import-v2.md)，其快照可以校验，任务中断后可以继续。
当集群遇到灾难时，你可以使用备份数据恢复集群。
BR 可以与其他方案配合使用，为数据多保留一份副本。

## 解决方案介绍

### GreptimeDB Standalone 的 DR 方案

该方案应对单个节点的故障，适合不使用集群的小型部署。

如果 WAL 和数据都在 Standalone 的本地磁盘上，使用备份恢复：

* RPO：备份间隔。
* RTO：分钟或小时级，取决于要恢复的数据大小。

在 IaaS 平台上，可以使用平台的磁盘快照。例如亚马逊 EC2 结合 EBS 卷提供了[备份和恢复解决方案](https://docs.aws.amazon.com/zh_cn/prescriptive-guidance/latest/backup-recovery/backup-recovery-ec2-ebs.html)。

如需更低的 RPO 和 RTO，使用远程 WAL 和对象存储运行 Standalone：

![DR-Standalone](/DR-Standalone.svg)

WAL 写入 Kafka，数据存入对象存储，因此节点及其本地磁盘损坏后，已写入的数据仍然可以恢复。该拓扑的设计目标是 **RPO=0** 和**分钟级 RTO**。

在新主机上恢复需要三部分：保存着未 flush 写入的 Kafka 集群、对象存储和元数据。单机实例的元数据（catalog、schema 和表定义）保存在本地磁盘的 `<data_home>/metadata` 下，参见[存储位置](/user-guide/concepts/storage-location.md)。请使用[元数据导出与导入](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)备份元数据。

### 基于单集群单区域部署的 DR 解决方案

![Single-region-single-cluster](/Single-region-single-cluster.svg)

该方案应对一个区域内单个节点或单个 AZ 的故障，设计目标是零 RPO 和秒级或分钟级 RTO。它是常见的生产基线，下面的跨区域方案都建立在它之上。这里的 AZ 是灾难恢复的逻辑单元：一个机房，或机房中的一部分。

集群部署在一个区域内，各角色分散在该区域的多个 AZ 上：

* **Frontend** 是无状态的。在负载均衡后面部署多个副本，某个副本挂掉只影响它上面正在处理的请求。参见[服务运行副本数配置](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#服务运行副本数配置)。
* **Metasrv** 以多副本运行并选举 leader，丢一个 follower 对上层透明，丢掉 leader 的代价是一次重新选举。元数据存放在外部后端（etcd、MySQL 或 PostgreSQL），请为该后端配置高可用并定期备份。参见[元数据管理](/user-guide/deployments-administration/manage-metadata/overview.md)与[元数据导出与导入](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)。
* **Datanode** 承载 Region。某个 Datanode 故障时，[Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) 会把它的 Region 在存活节点上重新打开。启用该功能的集群需要使用[共享存储](/user-guide/deployments-administration/configuration.md#storage-options)和 Remote WAL。使用本地 WAL 时，故障节点尚未 flush 的数据留在它自己的磁盘上，因此请使用 Remote WAL，避免恢复时丢失数据。
* **Kafka**（Remote WAL）和**对象存储**保存着节点故障后仍需保留的状态。Kafka 的副本数要能容忍 broker 故障，broker 和 Datanode 应分散到多个 AZ。

延迟：
- 读写和复制都只有区域内的往返

支持的高可用能力：
- 单个节点不可用，其 Region 在别处重新打开后，性能几乎不受影响
- 单个 AZ 不可用，集群继续提供服务；存活 AZ 的容量按全部负载规划时，性能不变

要达到上述 RPO 和 RTO：

1. 启用 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md)，该功能默认关闭。
2. 在存活的 Datanode 上预留接管故障节点 Region 的容量。
3. 缩短 WAL 回放时间，参见 [Region Failover 的恢复用时](/user-guide/deployments-administration/manage-data/region-failover.md#region-failover-的恢复用时)。
4. 上线前执行一次故障切换演练。

如需应对整个区域的故障，请使用下面的跨区域方案，或者将备份定期存放到另一个区域。

### 基于双活互备的 DR 解决方案

![Active-active failover](/active-active-failover.svg)

该方案应对节点级或站点级故障，适合不使用 Remote WAL 和对象存储的中小规模或边缘端部署。

两个 Standalone 节点都提供读写服务，并相互异步复制数据变更。对端或站点间网络故障时，健康节点继续服务，将待同步的数据变更保留在本地存储，并在对端恢复后继续发送。将两个节点部署在不同区域，可以实现区域级容灾。

RPO 是节点及其本地存储同时丢失时尚未复制到对端的数据变更，请监控复制延迟并保持在较低水平。RTO 由切换流量的外部负载均衡器、客户端驱动或服务发现系统决定。

:::tip 注意
**双活互备功能仅在 GreptimeDB 企业版中提供。**
:::

有关此解决方案的更多信息，请参阅[基于双活互备的 DR 解决方案](/enterprise/deployments-administration/disaster-recovery/dr-solution-based-on-active-active-failover.md)。

### 基于单集群跨区域部署的 DR 解决方案

![Cross-region-single-cluster](/Cross-region-single-cluster.svg)

该方案应对整个区域的故障，适合要求零 RPO 的中大型部署，设计目标是区域级容错、可扩展的写入能力、零 RPO 以及秒级或分钟级 RTO。

整个集群跨越三个区域，远程 WAL 和对象存储都启用跨区域容灾，由它们复制数据。Region 1 不可用时，其中的表 Region 会在其他区域打开并恢复。Region 3 作为副本，用于满足 Metasrv 的多数派协议。

要达到上述 RPO 和 RTO：

1. 启用 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md)，该功能默认关闭。
2. 跨区域部署 Kafka、对象存储、元数据后端和流量入口。元数据后端为 MySQL 或 PostgreSQL 时，请为其配置跨区域复制。
3. 在存活区域预留承载全部负载的容量。Datanode selector 按 round-robin、lease 或负载分配 Region。

机房与区域的可选布局，请参阅[基于单集群跨区域部署的 DR 解决方案](./dr-solution-based-on-cross-region-deployment-in-single-cluster.md)。

### 基于备份恢复的 DR 解决方案

![/BR-DR](/BR-DR.svg)

该方案以较低的成本应对整个集群或区域的故障，适合可以接受 RPO 为一个备份间隔的业务。

GreptimeDB Cluster 1 部署在 Region 1，BR 进程定期将数据从 Cluster 1 备份到 Region 2。如果 Region 1 的灾难导致 Cluster 1 无法恢复，将备份数据恢复到 Region 2 中的新集群（Cluster 2），即可恢复服务。

RPO 为备份间隔。RTO 为恢复数据所需的时间，根据数据大小为分钟级或小时级。

阅读[使用 Export/Import V2 导出和导入数据](./export-import-v2.md)获取详细信息。

### 解决方案比较

先按需要应对的故障选择方案，再比较 RPO、RTO 和成本。表中的 RPO 和 RTO 是各拓扑的设计目标。


|     DR 解决方案 | 容错目标 |  RPO | RTO | TCO | 场景 | 远程 WAL 和对象存储 | 备注 |
| ------------- | ------------------------- | ----- | ----- | ----- | ---------------- | --------- | --------|
|  独立模式的 DR 解决方案 | 单区域 | 备份间隔 | 分钟或小时级 | 低 | 单节点运行的小型部署 |  可选 | |
|  基于单集群单区域部署的 DR 解决方案 | 单区域，节点与 AZ 级 | 0 | 秒级或分钟级 | 中 | 部署在单个区域内的集群，常见的生产基线 | 必需 | 需启用 Region Failover |
|  基于双活互备的 DR 解决方案 | 跨区域 | 取决于待同步的数据变更和故障类型 | 取决于外部故障切换 | 低 | 中小规模或边缘端部署，对可用性和可靠性要求较高 |  可选 | 商业功能 |
|  基于单集群跨区域部署的 DR 解决方案 | 多区域 | 0 | 秒级或分钟级 | 高 | 中大型场景中对可用性和可靠性要求较高 |  必需 | |
|  基于 BR 的 DR 解决方案 | 备份存放在另一区域时为跨区域 | 备份间隔 | 分钟或小时级 | 低 | 可以接受 RPO 为一个备份间隔的业务 | 可选 | |


## 参考资料

* [使用 Export/Import V2 导出和导入数据](./export-import-v2.md)
* [备份与恢复数据](./back-up-&-restore-data.md)
* [基于双活互备的 DR 解决方案](/enterprise/deployments-administration/disaster-recovery/dr-solution-based-on-active-active-failover.md)
* [基于单集群跨区域部署的 DR 解决方案](./dr-solution-based-on-cross-region-deployment-in-single-cluster.md)
* [S3 对象副本概述](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication.html)
