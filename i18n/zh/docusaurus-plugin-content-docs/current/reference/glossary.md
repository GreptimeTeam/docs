---
keywords: [云原生, 可观测, 开源, 时序数据库, 车联网, 物联网, 日志, 指标, 事件, Rust]
description: 本文档解释 GreptimeDB 在可观测数据、存储、查询和运维中的常用术语。
---

# Glossary（术语表）

本文档解释 GreptimeDB 在可观测数据、存储、查询和运维中的常用术语。

---

## A

### Anomaly Detection (异常检测)
识别数据点、事件或观测值显著偏离常态的过程。在时序数据场景中，异常检测可辅助发现可能表征关键事件的非常规模式。

### Append Only Table (Append Only 表)
保留每次写入的数据行的表。它不执行去重和按行删除，通常用于日志、链路追踪和事件数据，过期数据通过 TTL 清理。参见[何时使用 append-only 表](/user-guide/deployments-administration/performance-tuning/design-table.md#何时使用-append-only-表)。

---

## C

### Cardinality (基数)
一列中不同值的数量，或一张表中不同 Tag 组合（时间序列）的数量。GreptimeDB 为无限基数设计，`trace_id`、用户 ID 等标识可以作为普通列存储和查询。参见[如何解决高基数问题](/user-guide/concepts/features-that-you-concern.md#如何解决高基数问题)。

### Cloud-Native Design (云原生架构)
利用云基础设施和服务完成部署、扩容和恢复的架构方式。GreptimeDB 可以在边缘设备上单机运行，也可以部署为分布式集群。

### Columnar Storage (列式存储)
按列而非按行组织数据的存储方式。查询可以只读取需要的列，类型和分布相近的值也可以放在一起压缩。

### Compaction
在后台把小的 SST 文件合并为较大文件的过程。它减少查询需要读取的文件数，并清理已删除和过期的数据。参见 [Compaction](/user-guide/deployments-administration/manage-data/compaction.md)。

---

<AnchorAlias id="d-1" />

## D

### Datanode (数据节点)
集群中承载 Region 的组件。Datanode 把数据写入 WAL 和内存，flush 为本地存储或对象存储中的 SST 文件，执行 compaction，并执行查询中涉及本节点 Region 的部分。增加 Datanode 可以扩展存储和查询能力。

### Decoupled Compute and Storage Architecture (存算分离架构)
计算资源和持久化数据分别管理的架构。GreptimeDB 集群使用共享对象存储时，增减 Datanode 不需要在节点之间搬迁数据文件。

---

## E

### Edge Database (边缘数据库)
部署在网络边缘侧（临近数据源或终端用户）的数据库系统，通过降低数据传输延迟实现实时数据处理。

### Edge Deployment (边缘部署)
在接近数据源的位置运行系统，以减少网络延迟和带宽消耗。满足资源要求的边缘设备可以运行单机版 GreptimeDB。

### Event Management (事件管理)
对日志、告警和状态变化等事件进行采集、组织和分析的过程。

### Exemplar
附加在指标上的样本，指向一次具体的请求，通常带有 `trace_id`。通过 exemplar 可以从图表上的一个点跳转到对应的 Trace。参见[查询 exemplar](/user-guide/query-data/promql.md#查询-exemplar)。

---

## F

### Field (字段)
用于保存测量值、日志内容、链路追踪属性和其他值的列语义。Field 列不属于主键。

### Flow
用 `CREATE FLOW` 定义的持续计算任务。它从源表读取新数据，把结果（例如每分钟的聚合值）写入 sink 表。参见[流计算](/user-guide/flow-computation/overview.md)。

### Flow Engine (Flow 引擎)
GreptimeDB 的持续计算引擎。它按批次查询源表，把计算结果写入 sink 表。

### Flownode
集群中运行 Flow 的组件。单机模式自带这一功能。参见[流计算](/user-guide/flow-computation/overview.md)。

### Frontend (前端节点)
集群中接收客户端连接的组件。Frontend 支持所有协议，负责权限校验和查询规划，把读写请求发送到承载相应 Region 的 Datanode，并合并结果。Frontend 无状态，可以独立扩容。

### Full-Text Index (全文索引)
用于加速文本列中词和短语搜索的索引，例如搜索日志内容。参见[全文索引](/user-guide/manage-data/data-index.md#全文索引)。

---

## G

### Garbage Collection (GC，垃圾回收)
在没有查询或 Region 引用某个数据文件之后，将其删除的过程。集群中由 Metasrv 调度，由 Datanode 删除文件。参见[垃圾回收](/user-guide/deployments-administration/manage-data/gc.md)。

---

## H

### HyperLogLog (HLL)
用少量且固定的内存估算不同值数量的算法。HLL 状态可以保存和合并，例如用每小时的状态计算每天的独立用户数。参见[近似去重计数](/reference/sql/functions/approximate.md#近似去重计数-hll)。

---

## I

### Interoperability (协议互操作性)
通过其他系统已在使用的接口交换数据的能力。GreptimeDB 支持用 OpenTelemetry（OTLP）、Prometheus Remote Write、InfluxDB 行协议、Loki、Elasticsearch Bulk、OpenTSDB、Splunk HEC、MySQL 和 PostgreSQL 协议写入，用 SQL、PromQL 和 Jaeger 查询接口查询。参见[协议](/user-guide/protocols/overview.md)。

### Inverted Index (倒排索引)
记录每个值出现在哪些行的索引，适合不同值较少的列，例如状态码或日志级别。参见[倒排索引](/user-guide/manage-data/data-index.md#倒排索引)。

### IoT Database (物联网数据库)
面向物联网设备高频数据的数据库，存储和查询时序测量、设备事件和日志，并随设备数量和数据量扩展。

### IoT Observability (物联网可观测性)
用指标、日志和事件监控物联网设备及相关服务的状态与行为，用于保障可靠性和诊断性能问题。

---

## J

### JSON2
[`JSON2`](/user-guide/logs/json2.md) 是面向日志和其他半结构化数据的 Beta 列类型。它以列式形式保存 JSON 子路径，支持点号路径、`json_get` 和可选的 type hint。非 append-only 表中的 JSON2 列支持 `last_row` 和 `last_non_null` 两种 merge mode，但不能用作主键。

---

<AnchorAlias id="l-1" />

## L

### Log Aggregation (日志聚合)
对一组日志执行 `SUM`、`COUNT` 等计算，得到用于分析和故障排查的汇总结果。

### Log Management (日志管理)
对日志进行采集、存储、查询和可视化的过程，用于性能分析和安全调查。

### Logical and Physical Tables (逻辑表与物理表)
逻辑表是用户创建和查询的表，物理表是实际保存数据的表。使用 Mito Engine 时，每张表有自己的物理存储；使用 Metric Engine 时，多张逻辑表共享一张物理表，每张逻辑表仍有自己的 schema，可以单独查询。

### LSM-Tree (日志结构合并树)
GreptimeDB 存储引擎采用的数据结构。写入先进入 WAL 和内存表（memtable），flush 时生成有序且不可变的 SST 文件，后台通过 compaction 合并这些文件。写入以顺序写为主，适合持续的高吞吐写入。

---

<AnchorAlias id="m-1" />

## M

### Maintenance Mode (维护模式)
集群的一项设置，用于在升级等计划内操作期间暂停 Region Failover 等自动的 Region 操作。参见[集群维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md)。

### Memtable (内存表)
保存 Region 最近写入数据的内存缓冲区，数据有序以便读取。flush 时，其内容写入 SST 文件。

### Merge Mode (合并模式)
去重表处理主键和时间戳都相同的多行数据时采用的规则。`last_row` 保留最新的一行，`last_non_null` 保留每个 Field 列最新的非空值。参见[创建带有 merge 模式的表](/reference/sql/create.md#创建带有-merge-模式的表)。

### Metasrv (元数据服务)
集群中管理元数据的组件，保存数据库、表结构、Region 路由和节点信息。Metasrv 为 Datanode 分配 Region，协调 DDL、Region 迁移和故障转移，并把自身状态存储在 PostgreSQL、MySQL 或 etcd 中。

### Metric Engine (指标引擎)
面向大量指标表的存储引擎。它把多张逻辑表映射到共享的物理宽表，复用列和元数据，从而降低存储开销，提高压缩率和查询效率。物理表由 Mito Engine 存储。

### Mito Engine (Mito 引擎)
GreptimeDB 的默认存储引擎，采用 LSM-Tree 设计，包含 WAL、memtable、不可变的 SST 文件和 compaction。数据可以存储在本地磁盘或对象存储上，远端文件可以使用本地缓存。

---

## N

### Narthex
面向时间序列存储和计算的实验性引擎。名字取自希腊神话：普罗米修斯盗火时，把火种藏在茴香秆（narthex）中带到人间。试用方法参见[写入 Narthex](/user-guide/ingest-data/for-observability/prometheus.md#写入-narthex)。

### Native Histogram (原生直方图)
Prometheus 的一种直方图，用一个带动态桶的样本表示，不再为每个桶保存一条时间序列，因此能用更少的序列提供更高的精度。参见[原生直方图](/user-guide/ingest-data/for-observability/prometheus.md#原生直方图)。

---

## O

### Object Store WAL (对象存储 WAL)
保存在 Amazon S3 等对象存储中的 WAL，部署时不需要为 WAL 准备持久化磁盘，也不需要 Kafka。单机模式下为实验性功能，集群模式下为 GreptimeDB 企业版的预览功能。参见[对象存储 WAL](/user-guide/deployments-administration/wal/object-store-wal.md)。

### Observability (可观测性)
通过系统的外部输出推断其内部状态的能力。指标、日志、链路追踪和事件是监控与调试的依据。

### Observability Database (可观测性数据库)
用一套系统存储指标、日志、链路追踪和事件，并支持关联查询的数据库。参见[为什么选择 GreptimeDB](/user-guide/concepts/why-greptimedb.md)。

### OpenTelemetry
用于采集和导出指标、日志与链路追踪的开源框架，提供 API、SDK 和协议。GreptimeDB 通过 OTLP/HTTP 接收这些数据。

---

## P

<AnchorAlias id="pipeline-数据管道" />

### Pipeline
数据写入前的解析和转换配置。Processor 解析或修改字段，transform 把字段映射为表的列和类型，dispatcher 根据记录中的值选择 Pipeline。Pipeline 支持时间戳解析、正则匹配、字段提取和类型转换。

### Primary Key (主键)
由一列或多列 Tag 组成，标识一条时间序列，并决定数据的排序方式。在去重表中，写入主键和时间戳都相同的数据行，会按 merge mode 更新已有的行。Append-only 表会同时保留这些行，主键也是可选的。

### PromQL (Prometheus 查询语言)
Prometheus 用于查询时序数据的语言。GreptimeDB 提供 PromQL 查询接口，可供 Grafana 的 Prometheus 数据源使用。测试结果、支持范围和已知差异见 [PromQL 兼容性说明](/user-guide/query-data/promql.md#局限)。

---

## R

### Read Replica (读副本)
GreptimeDB 企业版为表增加只读 Follower Region 的功能，用于扩展读取能力，降低 Leader Region 的查询压力。Leader 和 Follower 共享对象存储中的数据文件。通过 Datanode 分组可以把 Leader 和 Follower 部署到不同节点，隔离读写负载、缩短查询响应时间、支持跨地域访问并提高读取可用性。参见[读副本](/enterprise/read-replicas/overview.md)。

<AnchorAlias id="region-区域" />

### Region
表的水平分区，也是存储、调度和迁移的基本单位。每个 Region 由一台 Datanode 承载，把 Region 分布到更多 Datanode 即可扩展集群。

### Region Failover
Datanode 故障后自动恢复其 Region 的机制。Metasrv 在其他 Datanode 上重新打开这些 Region，由它们从共享存储读取数据文件，并从 Remote WAL 回放尚未 flush 的写入。参见 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md)。

### Region Migration (Region 迁移)
把 Region 从一个 Datanode 移到另一个，例如用于均衡负载或下线节点。使用共享存储时，数据文件留在原处。参见 [Region 迁移](/user-guide/deployments-administration/manage-data/region-migration.md)。

### Remote WAL
保存在 Datanode 之外的 Kafka 中的 WAL。Datanode 及其磁盘损坏后，尚未 flush 的写入仍然保留，因此 Region Failover 不会丢失数据。参见 [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md)。

### Repartition (重分区)
建表后调整分区边界的过程，包括合并已有分区和按新规则拆分分区。重分区使分区适应当前的数据分布，用于缓解热点、合并数据量很小的 Region。

### Rust
提供静态内存安全保证的系统编程语言。GreptimeDB 使用 Rust 实现。

---

## S

### Scalability (弹性扩展)
通过增加资源承载更多数据和查询的能力。GreptimeDB 集群可以分别扩展 Frontend、Datanode 和对象存储，并通过[分区](/user-guide/deployments-administration/manage-data/table-sharding.md)把一张表分布到多台 Datanode。

### Semantic Graph (语义图)
遥测数据中的服务、主机、Pod 等实体，以及它们之间的关系。它是实验性语义层的一部分，用 SQL 查询。参见[实体与关系](/user-guide/concepts/semantic-layer.md#实体与关系)。

### Semantic Layer (语义层)
可选的实验性元数据，描述每张表代表什么，并以语义图的形式提供遥测数据中的实体和关系。Agent 和其他工具可以用 SQL 查询。参见[语义层](/user-guide/concepts/semantic-layer.md)。

### Skipping Index (跳数索引)
让查询跳过不可能包含目标值的数据块的索引，适合在不同值很多的列上做精确匹配，例如 `trace_id`。参见[跳数索引](/user-guide/manage-data/data-index.md#跳数索引)。

### Soft Drop (软删除)
GreptimeDB 企业版在集群模式下提供的实验性功能，表被删除后，在保留期内仍可恢复。参见 [Soft-Drop Table](/enterprise/soft-drop.md)。

### SQL
用于定义、管理和查询关系数据的标准语言。GreptimeDB 支持用 SQL 查询指标、日志、链路追踪和事件数据。

### SST
Memtable flush 时生成的有序、不可变的数据文件。SST 默认采用 Apache Parquet 格式，可以附带索引。

### Stream Processing (流式处理)
对持续到达的数据进行处理的技术。GreptimeDB 的 Flow 引擎按批次处理新数据，并持续更新 sink 表中的聚合结果。

---

<AnchorAlias id="t-1" />

## T

### Table Engine (表引擎)
决定表数据如何写入、组织、合并和读取的组件。Mito Engine 是默认引擎，适用于各类数据；Metric Engine 基于 Mito Engine，面向大量指标表。参见[表引擎](/reference/about-greptimedb-engines.md)。

### Table Sharding (表分片)
把一张大表拆分为多个分区的技术。GreptimeDB 通过表分片把负载分散到多个 Region，提高大表和热点表的吞吐。

### Tag (标签)
用于标识时间序列的列语义。Tag 值相同的数据行属于同一条时间序列。Tag 通常保存主机名、服务名或设备 ID 等维度，并声明为 `PRIMARY KEY` 列。

### Time Index (时间索引)
每张 GreptimeDB 表有且仅有一个的时间戳列。数据按时间索引组织，带时间范围的查询只读取相关文件，时间窗口聚合、降采样等操作也基于它完成。

### Time Series Database (时序数据库)
面向带时间戳数据的数据库。GreptimeDB 支持时序场景，并用同一套数据模型支持指标、日志、链路追踪和事件数据。

### TQL (Telemetry Query Language)
在 SQL 语句中执行 PromQL 的 SQL 扩展，例如 `TQL EVAL`。查询结果可以通过 CTE 与其他 SQL 组合。参见 [TQL](/reference/sql/tql.md)。

### Trigger (触发器)
GreptimeDB 企业版的告警功能，按配置的周期执行 SQL 规则，条件匹配时通过 webhook 发送通知。Trigger 支持与 Alertmanager 兼容的 label 和 annotation。

### TTL (数据保留时间)
数据的保留时间，可以在数据库或表上设置，过期数据会自动删除。参见[使用 TTL 策略保留数据](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据)。

---

## U

### UDDSketch
用紧凑的 sketch 估算分位数（例如 p99 延迟）的算法，可以设置初始误差率。状态可以保存，并跨时间窗口合并。参见[近似分位数](/reference/sql/functions/approximate.md#近似分位数uddsketch)。

### Unified Analysis (统一分析)
用同一套查询工具分析多种信号。GreptimeDB 支持用 SQL 查询指标、日志、链路追踪和事件，并支持用 PromQL 查询指标。

### Unified Observability (统一可观测性)
用共同的数据模型、存储和查询工具处理指标、日志、链路追踪和事件数据的数据库架构。在 GreptimeDB 中，各类信号都采用 Tag、Timestamp、Field 列语义，并分别存放在各自的表中，也可以用宽事件建模。

---

## V

### Vector Processing (向量化处理)
批量处理一组值、而不是逐个处理的查询执行方式。GreptimeDB 查询引擎采用向量化执行，并在支持的操作中使用 SIMD 指令。

### Vehicle Data Collection (车载数据采集)
采集车辆传感器读数、GPS 定位和诊断信息等数据的过程。

### Vehicle-Cloud Integrated TSDB (车云协同时序数据库)
由车端或边缘系统采集数据、由云端服务存储和查询所有车辆数据的部署方式。

---

## W

### WAL (预写日志)
在确认写入之前记录数据的日志，用于在故障后恢复尚未 flush 到 SST 文件的数据。WAL 可以保存在本地磁盘、Kafka（Remote WAL）或对象存储中。参见 [WAL 概述](/user-guide/deployments-administration/wal/overview.md)。

### Wide Events (宽事件)
用较多字段描述一次操作或业务事件的结构化记录，可以包含用户 ID、会话 ID、trace ID、业务属性和请求元数据等高基数值。宽事件通常与 Observability 2.0 一起讨论，可以与指标、日志和链路追踪一同存储在 GreptimeDB 中。
