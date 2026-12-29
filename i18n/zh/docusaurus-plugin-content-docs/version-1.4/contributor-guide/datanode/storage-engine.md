---
keywords: [存储引擎, Mito, LSMT, 数据模型, Region]
description: 详细介绍了 GreptimeDB 的存储引擎架构、数据模型和 region 的概念，重点描述了 Mito 存储引擎的优化和组件。
---

# 存储引擎

## 概述

Mito 是 GreptimeDB 的默认存储引擎，基于 [LSM tree][1]，面向带时间索引的数据设计，包括指标、日志、链路追踪和事件。

## 架构

Mito 采用 LSM tree 引擎的常见结构：

![写入先进入 WAL，再进入可变 memtable。Flush 把冻结的 memtable 写成 SST 文件，compaction 合并 SST 文件，扫描同时读取 memtable 和 SST。](/mito-engine-architecture.zh.svg)

- **[WAL](wal.md)**：保证尚未 flush 的写入可以恢复。WAL 基于 `LogStore` 接口，日志可以保存在本地磁盘，也可以保存在 Kafka 等远程日志服务中。
- **[Memtable](memtable.md)**：在内存中接收写入。Flush 冻结当前可变的 memtable，换上一组新的 memtable 接收后续写入，再把冻结的部分写成 SST 文件。
- **SST 文件**：即 Sorted String Table，写入后不可变。行按主键和时间索引排序，参见 [SST 文件中的数据布局](#sst-文件中的数据布局)。
- **Compaction**：把较小的 SST 文件合并为较大的文件。默认策略是 [TWCS][3]，按时间窗口组织文件，并结合 TTL 清理过期数据。参见 [Compaction](/user-guide/deployments-administration/manage-data/compaction.md)。
- **Manifest**：记录 Region 的状态，包括 schema 和 SST 文件列表。打开 Region 时以 manifest 为准。
- **缓存**：保存查询经常读取的数据页、文件元数据和索引内容。

代码位于 [`src/mito2`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/mito2)。

[1]: https://en.wikipedia.org/wiki/Log-structured_merge-tree
[3]: https://cassandra.apache.org/doc/latest/cassandra/operating/compaction/twcs.html

## 数据模型

存储引擎提供的数据模型介于 `key-value` 模型和表模型之间：

```txt
tag-1, ..., tag-m, timestamp -> field-1, ..., field-n
```

每一行数据包含多个 tag 列，一个 timestamp 列和多个 field 列：

- `0 ~ m` 个 tag 列
  - tag 列是可空的
  - 在建表时通过 `PRIMARY KEY` 指定
- 必须包含一个 timestamp 列
  - timestamp 列非空
  - 在建表时通过 `TIME INDEX` 指定
- `0 ~ n` 个 field 列
  - field 列是可空的
- 数据按照 tag 列和 timestamp 列有序存储

## Region

数据在存储引擎中以 `region` 的形式存储，`region` 是引擎中的一个逻辑隔离存储单元。`region` 中的行必须具有相同的 `schema`（模式），该 `schema` 定义了 `region` 中的 tag 列，timestamp 列和 field 列。数据库中表的数据存储在一到多个 `region` 中。

## SST 文件中的数据布局

当 memtable 被 flush 时，Mito 会把其中的行写入不可变的 [Apache Parquet](https://parquet.apache.org) SST 文件。关于 Parquet 文件格式本身以及 SST 文件如何建立索引，详见[数据持久化和索引](data-persistence-indexing.md)。

在一个 SST 文件内，行按照 `(primary key, time index)` 排序。具有相同 primary key（tag 列）的行属于同一条时间序列，会连续存储并按时间戳排序。这种局部性使得扫描单条时间序列的成本更低，也有助于提升压缩效果。对于没有 primary key 的 append-only 表，行仅按 time index 排序。

例如，考虑一个存储主机指标的表：

```sql
CREATE TABLE host_metrics (
  host STRING,
  cloud_region STRING,
  ts TIMESTAMP TIME INDEX,
  cpu DOUBLE,
  memory DOUBLE,
  PRIMARY KEY (host, cloud_region)
);
```

Mito 会按 primary key 对行分组，并按时间排序，因此 SST 中的数据在概念上类似于：

| host | cloud_region | ts | cpu | memory |
| --- | --- | --- | --- | --- |
| host-a | us-east | 10:00 | 0.42 | 7.1 |
| host-a | us-east | 10:01 | 0.47 | 7.4 |
| host-a | us-west | 10:00 | 0.31 | 6.8 |
| host-b | us-east | 10:00 | 0.80 | 8.6 |

除了表中的列，Mito 还会在每个 SST 文件中存储三个内部列，以便在从多个 memtable 和 SST 文件读取时正确地合并、去重并应用删除操作：

- `__primary_key`：行的编码后 primary key（tags）。
- `__sequence`：行的 sequence number。
- `__op_type`：行的操作类型（put 或 delete）。

每个 Parquet SST 都会被切分为 row group，row group 是 Parquet 可以独立读取或跳过的单位。每个 row group 都带有列统计信息，例如最小值、最大值和 null 数量。Mito 还会为每个 SST 记录文件级元数据，包括时间范围、行数、row group 数量、可用索引以及 primary key 范围。这些统计信息会驱动下面介绍的扫描裁剪。

Mito 支持两种 SST 格式：`flat` 和 `primary_key`。`flat` 是新表的默认格式，适用于各种 primary key 基数，包括高基数 key。`primary_key` 是为了兼容旧表而保留的遗留格式。更多详情请参考 [SST format](/reference/sql/create.md#创建指定-sst-格式的表) 和[表设计指南](/user-guide/deployments-administration/performance-tuning/design-table.md#sst-格式)。

![Mito 默认的 flat SST 布局将文件级元数据与包含数据列和合并元数据的 Parquet row group 组合在一起。](/mito-sst-layout.zh.svg)

一个 SST 可能跨越多个 compaction time window。

## 扫描裁剪

Mito 会组合多个从粗到细的裁剪步骤，避免读取不可能匹配查询的数据：

1. **时间范围裁剪。** 如果文件和 memtable 的时间范围与查询时间范围不相交，就会在打开 reader 之前被跳过。对于时间序列查询，这通常是成本最低且最有效的步骤。
2. **Row group 统计信息。** 如果 row group 的 min-max 统计信息能够证明没有任何行匹配谓词，则会跳过整个 row group。
3. **索引。** 倒排索引、跳数索引和全文索引可以针对统计信息无法处理的谓词提供更精细的裁剪。详见[数据持久化和索引](data-persistence-indexing.md)。

<img src="/scan-pruning.svg" alt="Scan pruning pipeline" style={{width: '80%', margin: '0 auto'}}/>
