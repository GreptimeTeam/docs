---
keywords: [核心概念, database, table, 时间索引, 主键, append-only, TTL, table engine, Region, 分区, WAL, Compaction, Narthex, 倒排索引, 全文索引, 跳数索引, Pipeline, Flow, 语义层]
description: 介绍 GreptimeDB 的主要概念，包括数据组织、存储、索引，以及处理与计算。
---

# 核心概念

## 数据组织

### 数据库

Database 是表和其他对象的命名空间，用于组织数据和管理访问。

<AnchorAlias id="time-series-table" />

### 时序表

GreptimeDB 的表使用关系 schema，并且有且仅有一个时间索引。列采用 Tag、Timestamp、Field 语义。指标、日志、trace 和事件使用同一套表模型，schema 和表选项按各自的特点设置。

表可以用 SQL 创建，也可以由支持的写入协议自动创建。详见[数据模型](./data-model.md)。

### 时间索引与主键

时间索引记录样本或事件时间，存储引擎据此按时间组织和裁剪数据。

主键列采用 Tag 语义，标识一条时间序列或一组相关记录，并决定数据的排序方式。

### 去重表与 Append-only 表

在去重表中，写入主键和时间索引都相同的数据行，会按表的 [`merge_mode`](/reference/sql/create.md#创建带有-merge-模式的表)更新已有的行，适合指标。

[Append-only 表](/reference/sql/create.md#创建-append-only-表)保留所有写入的行，主键是可选的，适合日志和 trace。

### 数据类型

GreptimeDB 的列是强类型。自动生成 schema 可以创建表和添加兼容的列，但写入已有列的值必须符合该列类型，或能够转换为该类型。详见[数据类型](/reference/sql/data-types.md)。

### TTL

TTL（Time to Live）指定数据保留多长时间，可以在数据库或表上设置，过期数据自动删除。详见[使用 TTL 策略保留数据](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据)。

### 语义层

语义层说明每张表代表什么，例如信号类型、来源和单位，以及数据中的实体之间有什么关系。Agent 和工具可以用 SQL 查询这些信息。详见[语义层](./semantic-layer.md)。

## 存储

<AnchorAlias id="table-engine" />

### 表引擎

表引擎决定表数据如何写入、组织、合并和读取。主要引擎是：

- **Mito Engine**：用于一般的时间索引表，包括日志、trace 和事件数据。
- **Metric Engine**：基于 Mito Engine，针对大量 Prometheus 风格的指标表做优化。每个指标是一张逻辑表，多张逻辑表共享一张物理表。

详见[表引擎](/reference/about-greptimedb-engines.md)。

<AnchorAlias id="table-region" />

### Region

Region 是表的物理分区，也是存储、调度和迁移的基本单位。在集群中，Region 分布在不同的 Datanode 上。客户端通过 Frontend 访问表，不需要直接指定 Region。

### 分区

分区规则按列值的范围或哈希把一张表拆分为多个 Region，让写入和查询分散到各个 Datanode。详见[表分片](/user-guide/deployments-administration/manage-data/table-sharding.md)。

### 预写日志（WAL）

默认情况下，GreptimeDB 先把写入记录到 WAL，再向客户端确认，并用 WAL 恢复尚未写入数据文件的数据。WAL 可以保存在本地磁盘、Kafka 等位置。详见[预写日志](/user-guide/deployments-administration/wal/overview.md)。

### 存储位置

数据文件可以保存在本地磁盘，也可以保存在 Amazon S3、Google Cloud Storage、Azure Blob Storage 等对象存储中。使用对象存储时，内存和本地磁盘缓存近期和常用的数据。详见[存储位置](./storage-location.md)。

### 存储格式

数据文件（SST）默认使用列式存储格式 Parquet。

**Narthex**（实验性）是面向指标的存储格式，按时间序列组织数据，与原生 PromQL 引擎配合使用。试用方法见[写入 Narthex](/user-guide/ingest-data/for-observability/prometheus.md#写入-narthex)。

### Compaction

Compaction 在后台把小的数据文件合并成较大的文件，减少查询需要读取的文件，并清理已删除和过期的数据。详见 [Compaction](/user-guide/deployments-administration/manage-data/compaction.md)。

## 索引

索引让查询跳过不可能匹配过滤条件的数据。索引是可选的，也可以在已有的表上添加。详见[索引](/user-guide/manage-data/data-index.md)。

### 倒排索引

[倒排索引](/user-guide/manage-data/data-index.md#倒排索引)适合取值较少的列，例如状态码和日志级别。

### 跳数索引

[跳数索引](/user-guide/manage-data/data-index.md#跳数索引)适合在取值很多的列上做精确匹配，例如 `trace_id`，占用的存储比倒排索引少。

### 全文索引

[全文索引](/user-guide/manage-data/data-index.md#全文索引)加速在文本列中搜索单词和短语，例如搜索日志内容。

## 处理与计算

### Pipeline

Pipeline 在写入阶段处理数据，可以在数据进入表之前解析、转换、增强和路由传入的记录。详见 [Pipeline](/user-guide/logs/use-custom-pipelines.md)。

### Flow

Flow 在数据行进入源表后执行连续计算。它持续更新结果，并将结果物化到结果表（sink table）；结果表可以像其他表一样查询和管理。详见 [Flow 计算](/user-guide/flow-computation/overview.md)。

### View

View 是以虚拟表形式呈现的命名 SQL 查询。它保存查询定义，不物化查询结果；查询 View 时仍会读取底层表。详见[视图](/user-guide/query-data/view.md)。
