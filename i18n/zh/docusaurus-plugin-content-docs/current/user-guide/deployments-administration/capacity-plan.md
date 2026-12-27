---
keywords: [容量规划, CPU 需求, 内存需求, 存储需求, 压缩率, region_statistics, 数据保留策略]
description: 规划 GreptimeDB 的 CPU、内存、存储、WAL 和缓存容量，并使用 information_schema.region_statistics 测量实际数据的落盘比例。
---

# 容量规划

本文介绍如何规划 GreptimeDB 的 CPU、内存、存储、WAL 和缓存容量。开始之前，先收集以下数据：

- 每秒写入的数据点数或日志行数，以及每日原始数据的字节数
- 每秒查询数，以及查询读取的时间范围
- 数据保留时间

运行中的监控方法参见[监控](/user-guide/deployments-administration/monitoring/overview.md)。

## CPU

初始规划时，可以将 30% 的 CPU 资源用于写入，70% 用于查询和分析。

CPU 与内存的比例推荐为 1:4，例如 8 核 32 GB。如果负载以写入为主、查询较少，可以使用 1:2，例如 8 核 16 GB。

并发查询和大范围扫描会占用更多 CPU。如果 CPU 使用率持续偏高，并且延迟超出目标，则需要增加核数。

## 内存

基本负载建议至少 8 GB，较高负载建议至少 32 GB。内存越大，可缓存的数据越多，查询越快。

GreptimeDB 根据主机内存或容器的内存限制计算写缓冲区、缓存和扫描内存的默认上限，因此每个容器都要设置内存限制。

## 存储空间

原始日志和指标落盘后通常约为原始大小的 1/10。确定容量时，用一份实际数据样本测出落盘比例，再据此计算：

```text
存储空间 = 每日原始字节数 × 保留天数 × 落盘比例

落盘比例 = (sst_size + index_size) / 样本的原始字节数
```

压缩既节省存储成本，也减少查询读取的字节数。与对象存储结合后，同样的预算可以保留更长时间的数据。

### 测量落盘比例

1. 按生产环境计划使用的表结构、主键、索引和表选项建表。
2. 写入覆盖数小时的实际数据样本，并记录其原始字节数，例如日志文件的大小。
3. 将数据写入存储并合并文件：

   ```sql
   ADMIN flush_table('app_logs');
   ADMIN compact_table('app_logs', 'swcs', '86400');
   ```

4. 查询表的大小：

   ```sql
   SELECT
     t.table_name,
     SUM(r.region_rows) AS region_rows,
     SUM(r.memtable_size) AS memtable_size,
     SUM(r.sst_size) AS sst_size,
     SUM(r.index_size) AS index_size
   FROM information_schema.region_statistics r
   JOIN information_schema.tables t ON r.table_id = t.table_id
   WHERE t.table_name = 'app_logs'
   GROUP BY t.table_name;
   ```

   ```text
   +------------+-------------+---------------+----------+------------+
   | table_name | region_rows | memtable_size | sst_size | index_size |
   +------------+-------------+---------------+----------+------------+
   | app_logs   |     6410170 |             0 | 81007688 |    3848271 |
   +------------+-------------+---------------+----------+------------+
   ```

   `sst_size` 是数据文件的大小，`index_size` 是索引文件的大小，单位均为字节。如果 `memtable_size` 不为 `0`，再执行一次 flush。

5. 计算落盘比例。本例使用 [LogHub](https://github.com/logpai/loghub) 公开的 HDFS 日志，取前 6,410,170 行，原始文本共 900,000,048 字节。日志解析为进程 ID、级别、组件和内容等列，级别和组件列建立了倒排索引，内容列建立了全文索引。

   ```text
   (81007688 + 3848271) / 900000048 = 0.094
   ```

对于 Metric Engine 的表，例如 Prometheus Remote Write 自动创建的表，请查询物理表，例如 `greptime_physical_table`，逻辑表的数据都存储在其中。

各列的含义参见 [REGION_STATISTICS](/reference/sql/information-schema/region-statistics.md)。

### 计算存储空间

使用上面样本的比例，每日 200 GB 原始日志、保留 30 天，需要的空间为：

```text
200 GB × 30 × 0.094 = 564 GB
```

将所有表的结果相加，再加上预期的增长量。使用对象存储时，该值是 bucket 的用量，不需要预先分配。使用本地存储时，该值是磁盘容量。compaction 会先写入合并后的文件，再删除旧文件，因此本地磁盘需要留出空闲空间。

为每张表或每个数据库设置[保留策略](/user-guide/concepts/features-that-you-concern.md#可以按表设置-ttl-或保留策略吗)，将存储用量控制在规划范围内。

存储选项参见[存储配置](/user-guide/deployments-administration/configuration/storage.md)。

## WAL

WAL 保存尚未 flush 到数据文件的写入。

- **本地 WAL**：磁盘容量需要能够容纳若干个 flush 周期的写入量。默认情况下，超过 10 分钟没有 flush 的 Region 会自动 flush（`auto_flush_interval`）。
- **Remote WAL（Kafka）**：数据 flush 之后，会在下一次清理时删除。使用默认的 flush 间隔（`10m`）和清理间隔（`auto_prune_interval`，`30m`）时，按以下公式估算 Kafka 的存储空间：

  ```text
  Kafka 存储空间 = 写入速率 × (10 分钟 + 30 分钟) × 副本数
  ```

  例如，写入速率为 5 MB/s、三副本时，需要 5 MB × 2400 × 3 = 36 GB。Kafka 以日志段为单位删除数据，因此还要为每个 topic 副本加上一个日志段的大小，并将估算值与 WAL topic 的实际大小进行比较。

配置方法参见 [Local WAL](/user-guide/deployments-administration/wal/local-wal.md) 和 [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md)。

## 使用对象存储时的本地磁盘

使用对象存储时，Datanode 的本地磁盘用于存放数据文件和索引的缓存、日志，以及本地 WAL（如果使用）。每个节点通常配置 200 GB 左右。

缓存容量按高频查询读取的数据量确定。例如，仪表盘查询最近 24 小时的数据时，取一天数据的落盘大小，再除以 Datanode 数量。调整方法参见[增大缓存大小](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md#增大缓存大小)。

<AnchorAlias id="举例" />

## 示例

一个每秒处理约 200 个简单查询、写入约 300,000 个数据点，并使用对象存储的部署，可以从以下资源开始：

- CPU：8 核
- 内存：32 GB
- 本地磁盘：200 GB

接入生产负载后，观察写入延迟、查询延迟和内存占用，优先扩容最先达到上限的组件。相关指标和阈值参见[告警规则](/user-guide/deployments-administration/monitoring/alerts.md)。
