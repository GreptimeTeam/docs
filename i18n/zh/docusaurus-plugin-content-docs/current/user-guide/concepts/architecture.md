---
keywords: [架构, 计算存储分离, Metasrv, Frontend, Datanode, Flownode, 对象存储, WAL]
description: GreptimeDB 单机与分布式架构概览，包括组件职责，以及写入、查询和 Flow 路径。
---

# 架构

GreptimeDB 可以单机运行，也可以组成分布式集群。两种方式使用相同的 SQL、PromQL 和写入协议，都可以把数据文件保存在对象存储中，存储容量不受计算节点限制。

| 部署方式 | 适用场景 |
| --- | --- |
| 单机 | 一个节点能承担全部负载：开发测试、边缘设备，以及中小规模的生产系统 |
| [双活互备](/enterprise/deployments-administration/disaster-recovery/overview.md)（企业版） | 两个节点互为备份，适合中小规模或边缘端部署，无需搭建分布式集群 |
| 分布式集群 | 负载超过单个节点，或者需要横向扩展计算能力，并在节点故障后自动恢复 |

关于实时监控与历史分析为什么可以共用这套存储和查询基础，参见[为什么选择 GreptimeDB](./why-greptimedb.md#实时监控与历史分析共用一套系统)。

## 高层架构

![客户端访问 Frontend，Frontend 根据 Metasrv 的元数据把读写请求发给 Datanode。Datanode 把写入记录到 WAL，把数据文件保存到对象存储。](/greptimedb-distributed-architecture.zh.svg)

## 数据如何分布

一张表有一个或多个 Region，每个 Region 保存表的一部分数据，[分区规则](/user-guide/deployments-administration/manage-data/table-sharding.md)决定每一行属于哪个 Region。在集群中，一张表的 Region 分布在不同的 Datanode 上，共同承担写入和查询。

![示例：一张分区表有六个 Region，分布在三个 Datanode 上。增加一个 Datanode 后，Region 6 迁移到新节点，数据文件仍保存在共享对象存储中。](/cluster-scaling.zh.svg)

使用共享对象存储时，把 Region [迁移](/user-guide/deployments-administration/manage-data/region-migration.md)到另一个 Datanode 不需要复制数据文件。集群的扩容和故障恢复都以此为基础：

- **扩容**：增加 Datanode，再把 Region 迁移过去。表的 Region 数量不足时，先[拆分分区](/user-guide/deployments-administration/manage-data/repartition.md)。
- **故障恢复**：配合 Remote WAL，[Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) 可以在其他 Datanode 上自动重新打开故障节点的 Region。

生产集群的扩容步骤，以及各组件故障时的影响，参见[生产部署](/user-guide/deployments-administration/production-deployment.md)。

## 组件

集群包含三个核心组件，以及用于 Flow 的可选组件：

- **Frontend**：接收各种[客户端协议](/user-guide/protocols/overview.md)的请求，负责鉴权、规划分布式查询和转发读写。Frontend 无状态，可以随时增减。
- **Datanode**：承载 Region，执行读写，记录 [WAL](/user-guide/deployments-administration/wal/overview.md)，并把数据文件保存到配置的[存储位置](./storage-location.md)。
- **Metasrv**：管理表定义、Region 位置等[元数据](/user-guide/deployments-administration/manage-metadata/overview.md)，并在 Datanode 之间调度 Region。
- **Flownode（可选）**：运行 [Flow](/user-guide/flow-computation/overview.md) 任务，持续计算并把派生数据写入 sink table。

单机模式由一个 GreptimeDB 进程提供这些数据库能力，不需要分别部署各组件。

## 工作方式

下面描述分布式模式的处理路径。单机模式在同一个进程中完成相应的数据库操作。

### 写入路径

1. 客户端通过支持的写入协议发送数据。
2. Frontend 根据 Metasrv 中的元数据确定表和 Region 的路由。
3. Frontend 拆分请求，把数据行转发到承载目标 Region 的 Datanode。
4. Datanode 写入内存和配置的 [WAL](/user-guide/deployments-administration/wal/overview.md)，之后在达到 flush 条件时，最终将不可变数据文件写入表指定的[存储后端](./storage-location.md)。

### 查询路径

1. 客户端提交 SQL、PromQL，或明确支持的查询 API，例如 Jaeger 兼容接口。
2. Frontend 规划查询，并把任务下发到承载相关 Region 的 Datanode。
3. Datanode 读取内存数据和持久化文件，在适用时使用本地缓存加速，并通过数据裁剪和索引执行查询，返回部分结果。
4. Frontend 合并结果并返回客户端。

### Flow 路径（可选）

启用 Flow 后，数据路径由 Frontend 中转。Flownode 通过 Frontend 查询源表，并把物化结果写入 sink table。源表和 sink table 分别使用自己的 schema、TTL、索引和存储设置。详见 [Flow 计算](/user-guide/flow-computation/overview.md)。

各类存储的职责参见[存储位置](./storage-location.md)，实现细节参见 [Contributor Guide](/contributor-guide/overview.md)。
