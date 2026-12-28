---
keywords: [特性, metrics, logs, traces, 更新, 删除, TTL, 压缩, 高基数, Flow, 对象存储, 灾备, 地理计算, JSON]
description: 回答 GreptimeDB 数据语义、存储、性能、灾备、地理计算和 JSON 支持等常见技术问题。
---

# 常见问题

## GreptimeDB 如何处理 metrics、logs 和 traces？

GreptimeDB 用同一个引擎处理指标、日志和链路追踪，并采用共同的 Tag、Timestamp、Field 列语义。三类信号可以使用不同的物理表、schema、索引、TTL 和写入方式。

所有信号都可以使用 SQL 查询，指标还可以使用 PromQL，链路追踪还提供单独的 Jaeger 兼容查询接口。Flow 可以持续计算源表数据，并把聚合结果物化到 sink table。详见[数据模型](./data-model.md)、[日志](/user-guide/logs/overview.md)和[链路追踪](/user-guide/traces/overview.md)。

## 支持更新数据吗？

支持，更新通过写入完成。写入一行与已有数据主键和时间索引相同的数据，就会更新它的 Field。更新方式由表的 `merge_mode` 决定：`last_row` 保留最后写入的整行，是 SQL 建表的默认值；`last_non_null` 只更新新行中有值的 Field。需要修改主键或时间戳时，写入新行并删除旧行。

Append-only 表保留所有写入的行，主键重复时会新增一行。详见[更新数据](/user-guide/manage-data/overview.md#更新数据)、[`merge_mode`](/reference/sql/create.md#创建带有-merge-模式的表)，分区表参见[表分片](/user-guide/deployments-administration/manage-data/table-sharding.md#分区)。

## 支持删除数据吗？

支持。可以用 SQL 删除匹配的数据、清空表，或通过 TTL 自动过期。Append-only 表使用 `TRUNCATE` 和 TTL 清理数据，不支持按行删除。详见[删除数据](/user-guide/manage-data/overview.md#删除数据)。

## 可以按表设置 TTL 或保留策略吗？

可以。TTL 可以设置在 database 或 table 层级，table 自己的设置优先。详见[使用 TTL 策略保留数据](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据)。

## 压缩率是多少？

日志和指标的压缩率通常在 10 倍以上，具体取决于数据内容和表结构。公开测试的结果：

- 83 GB etcd 原始日志占用 3.03 GB，压缩率约 27 倍；Loki 占用 6.59 GB（[报告](https://greptime.cn/blogs/2025-08-07-beyond-loki-greptimedb-log-scenario-performance-report.html)）。
- 10 GB nginx 日志解析为结构化列后占用 1.3 GB（[报告](https://greptime.cn/blogs/2025-03-07-greptimedb-log-benchmark)）。
- 1.036 亿行 TSBS 数据占用 1.1 GB，TimescaleDB 占用 20 GB（[报告](https://greptime.cn/blogs/2025-12-09-greptimedb-vs-timescaledb-benchmark)）。

用 [Pipeline](/user-guide/logs/use-custom-pipelines.md) 把日志解析为列，可以得到更高的压缩率。测量自己的数据时，写入一份样本并 flush，用原始大小除以 `sst_size`，步骤见[用自己的数据评估](/getting-started/evaluate-with-your-own-data.md)。

## 如何解决高基数问题？

GreptimeDB 为无限基数设计，Greptime 已在 10 亿基数下完成内部测试。`trace_id`、用户 ID、容器 ID 这类标识可以作为普通列直接存储和查询。

[OpenAI](https://greptime.cn/blogs/2026-11-04-openai-spark-observability) 用 GreptimeDB 记录每个 Spark task 的指标，每天新增数百万到数千万条时间序列。

- **面向高基数的存储格式。** 新表的主键列按列存储，减少每条时间线占用的内存和存储。设计细节见 [Flat Format 工程文章](https://greptime.cn/blogs/2025-12-22-flat-format)。
- **按列选择索引。** `trace_id` 等高基数列用跳数索引，低基数过滤条件用倒排索引，文本检索用全文索引。详见[索引](/user-guide/manage-data/data-index.md)。
- **Append-only 表。** 日志、链路追踪等不可变记录不需要去重计算。
- **分区。** 为表设置分区，可以把 Region 分布到集群的各个 Datanode。

主键的选择方法见[表设计指南](/user-guide/deployments-administration/performance-tuning/design-table.md)。

## 支持持续聚合或降采样吗？

支持。[Flow](/user-guide/flow-computation/overview.md)会在新数据行写入源表时持续计算，并把结果物化到 sink table。它可以用于固定窗口聚合和降采样，源数据则按自己的 TTL 保留。

## 可以把数据存到云上的对象存储吗？

可以。持久化数据文件可以存入 Amazon S3、Google Cloud Storage、Azure Blob Storage、阿里云 OSS 和支持的 S3 兼容服务。详见[存储位置](./storage-location.md)和[存储选项](/user-guide/deployments-administration/configuration.md#storage-options)。

## 性能对比其他方案怎么样？

已公开的测试覆盖 InfluxDB、TimescaleDB、Mimir、ClickHouse、Elasticsearch、Loki 和 SQLite，每份报告都列出了硬件、版本和配置：

- [InfluxDB v2](https://greptime.cn/blogs/2024-08-08-report)：TSBS，1.0368 亿行。GreptimeDB 的写入吞吐是对方的 2 倍以上，大数据量查询最高快 11 倍。
- [TimescaleDB](https://greptime.cn/blogs/2025-12-09-greptimedb-vs-timescaledb-benchmark)：TSBS，1.036 亿行，8 vCPU。写入 285,301 行/秒，对方 131,531 行/秒；存储占用 1.1 GB，对方 20 GB；15 类查询中有 13 类更快。
- [Grafana Mimir](https://greptime.cn/blogs/2024-08-01-grafana)：100 个 Datanode，数据存放在 S3，持续写入约 4000 万点/秒，活跃时间序列 6.1 亿。
- [ClickHouse 和 Elasticsearch](https://greptime.cn/blogs/2025-03-07-greptimedb-log-benchmark)：结构化 nginx 日志，GreptimeDB 写入 185,535 行/秒，ClickHouse 166,667，Elasticsearch 39,401；存储占用分别为原始日志的 13%、26% 和 102%。
- [Loki](https://greptime.cn/blogs/2025-08-07-beyond-loki-greptimedb-log-scenario-performance-report.html)：写入 12.1 万行/秒，对方 7.8 万行/秒；83 GB 原始日志占用 3.03 GB，对方 6.59 GB；关键词检索快 40～80 倍。
- [JSONBench](https://greptime.cn/blogs/2025-03-18-json-benchmark-greptimedb)：2025 年 3 月，10 亿条 JSON 文档冷查询排名第一。
- [Qualcomm SA8155P 上的 SQLite](https://greptime.cn/blogs/2024-08-30-sqlite)：1000 万行 TSBS 数据，GreptimeDB Edge 占用 87 MB，SQLite 占用 1,686 MB。

测量自己的负载，见[用自己的数据评估](/getting-started/evaluate-with-your-own-data.md)。

## 有灾难恢复方案吗？

有，按部署模式和恢复目标选择：

- 单机实例使用 Remote WAL 和对象存储恢复。
- 集群使用 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) 恢复故障 Datanode 上的 Region，也可以跨区域部署。
- 所有部署都可以使用备份与恢复。
- [企业版](/enterprise/overview.md#开源版与企业版对比)增加双活互备：两个节点互为备份，适合中小规模或边缘端部署，无需搭建分布式集群。

Region Failover 默认关闭，需要在 Metasrv 配置中开启。对象存储只保存数据文件，元数据需要单独备份。各方案的 RPO 和 RTO 见[灾难恢复](/user-guide/deployments-administration/disaster-recovery/overview.md)。

<AnchorAlias id="支持地理空间索引吗" />

## 支持地理空间计算吗？

支持。GreptimeDB 提供处理 WKT、Geohash、H3、S2、空间关系、距离和面积的 SQL 函数。需要按区域过滤时，可以把每个点的 H3、Geohash 或 S2 单元存为普通列，并建[跳数索引或倒排索引](/user-guide/manage-data/data-index.md)：

```sql
CREATE TABLE trips (
  ts TIMESTAMP TIME INDEX,
  lat DOUBLE,
  lon DOUBLE,
  h3_cell STRING SKIPPING INDEX
) WITH ('append_mode' = 'true');

INSERT INTO trips VALUES
  ('2026-12-01 08:00:00', 30.25, 120.17, h3_cell_to_string(h3_latlng_to_cell(30.25, 120.17, 8)));

SELECT ts, lat, lon
FROM trips
WHERE h3_cell = h3_cell_to_string(h3_latlng_to_cell(30.25, 120.17, 8));
```

详见[地理函数](/reference/sql/functions/geo.md)。

## 支持 JSON 数据吗？

GreptimeDB 提供两种 JSON 列类型：

- [`JSON2`](/user-guide/logs/json2.md) 从 v1.2 开始提供（Beta），面向日志和其他半结构化数据，以结构化列式形式保存子路径，支持点号路径、`json_get` 和可选的 type hint。
- 实验性的 [`JSON`](/reference/sql/data-types.md#json-type-experimental) 类型用于存储通用 JSON 值，可以使用 [JSON 函数](/reference/sql/functions/json.md)读取和处理。

声明了 type hint 的 JSON2 子路径可以建[倒排索引](/user-guide/logs/json2.md#子路径倒排索引)、[跳数索引](/user-guide/logs/json2.md#子路径跳数索引)和[全文索引](/user-guide/logs/json2.md#子路径全文索引)。需要索引的属性应使用 JSON2 或有明确类型的普通列存储。

## 更多问题？

部署、迁移、运维和 schema 等问题参见完整的[常见问题](/faq-and-others/faq.md)。
