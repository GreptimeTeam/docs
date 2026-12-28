---
keywords: [greptimedb 引擎, Mito 引擎, Metric 引擎, File 引擎, 表引擎]
description: GreptimeDB 中所有表引擎的概述。
---

# GreptimeDB 表引擎

## 概述

GreptimeDB 提供三种存储模型不同的表引擎：Mito、Metric 和 File。

### Mito 引擎

Mito 是 `CREATE TABLE` 的默认表引擎，用于存储日志、链路追踪、事件和时序数据。它采用 [LSM-tree][1] 设计，包含预写日志（WAL）、memtable、不可变的 SST 文件和按时间窗口执行的 compaction，在高吞吐写入的同时保持查询性能。

Mito 可以把 SST 文件存储在本地磁盘、Amazon S3 及兼容 S3 的服务、Google Cloud Storage、Azure Blob Storage 或阿里云 OSS 上。使用对象存储时，Mito 通过本地的多级缓存降低访问延迟和请求成本。

[1]: https://en.wikipedia.org/wiki/Log-structured_merge-tree

### Metric 引擎

Metric 引擎面向指标数据：表的数量多，每张表较小，列也相近。例如，一套 Prometheus 监控可能有数千张指标表。

多张逻辑表共享一张物理宽表，复用列和元数据，不需要为每张逻辑表建立单独的物理存储。这样可以减少存储和元数据开销，提高压缩率和指标查询效率。物理表由 Mito 存储。

你可以独立创建和查询每张逻辑表。SQL 示例和存储格式的选择见 [Metric Engine 用户指南](/user-guide/deployments-administration/manage-data/metric-engine.md)。

### File 引擎

通过 `CREATE EXTERNAL TABLE` 创建的表使用 File 引擎。它直接读取本地存储或对象存储中的 CSV、JSON、Parquet 和 ORC 文件，不需要导入或转换。File 引擎的表是只读的，可以在 SQL 中与普通表一起查询，适合在导入前查看文件内容，或与已有数据做关联分析。

完整示例（包括嵌套 JSON 字段的查询方法）请参阅[查询外部数据](/user-guide/query-data/query-external-data.md#查询嵌套-json-字段)。

## 引擎选择指南

### 何时使用各种引擎

- **Mito 引擎**：用于日志、链路追踪、事件等大多数表。`CREATE TABLE` 省略 `ENGINE` 子句时默认使用 Mito。

- **Metric 引擎**：用于 Prometheus 风格的指标，即大量列相近的表。Prometheus Remote Write 和 OTLP 指标默认使用该引擎。

- **File 引擎**：用于直接查询外部文件，例如一次性分析，或查询其他数据管道生成的文件。

### 在 SQL 中指定引擎类型

创建常规表时，通过 [`CREATE TABLE`](/reference/sql/create.md#create-table) 的 `ENGINE` 子句选择 Mito 或 Metric。[`CREATE EXTERNAL TABLE`](/reference/sql/create.md#create-external-table) 使用 File 引擎，并通过 `WITH` 子句指定文件位置和格式。
