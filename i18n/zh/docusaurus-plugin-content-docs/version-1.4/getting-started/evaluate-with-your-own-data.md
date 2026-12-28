---
keywords: [评估, 压缩率, 存储占用, PoC, 性能测试]
description: 将自己的日志样本写入 GreptimeDB，测量落盘大小，并运行典型查询。
---

# 用自己的数据评估

准备一份已知原始大小的日志样本，写入后比较原始大小和落盘大小，再运行团队常用的查询。以下步骤适用于按[快速开始](/getting-started/quick-start.md)启动的单机实例。

1. 导出一份有代表性的样本，保存为 `sample.ndjson`，每行一个 JSON 对象。下面的命令假定字段为 `ts`（毫秒级 Unix 时间戳）、`service`、`level`、`message` 和 `duration_ms`，请按实际数据修改字段名。记录行数和字节数：

   ```shell
   wc -l -c sample.ndjson
   ```

2. 写入数据。内置的 `greptime_identity` Pipeline 会根据 JSON 字段自动创建一张 append-only 表：

   ```shell
   curl -X POST \
     "http://localhost:4000/v1/ingest?db=public&table=eval_logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms" \
     -H "Content-Type: application/x-ndjson" \
     --data-binary @sample.ndjson
   ```

   HTTP 请求体默认上限为 64 MB，样本更大时拆成多个文件依次写入。

3. 用 MySQL 客户端执行 flush，再查询表的大小：

   ```sql
   ADMIN flush_table('eval_logs');

   SELECT
     sum(r.region_rows) AS row_count,
     sum(r.sst_size) AS sst_bytes,
     sum(r.index_size) AS index_bytes
   FROM information_schema.region_statistics r
   JOIN information_schema.tables t ON r.table_id = t.table_id
   WHERE t.table_schema = 'public' AND t.table_name = 'eval_logs';
   ```

   `row_count` 应与第 1 步的行数一致。用原始字节数除以 `sst_bytes`，得到相对 NDJSON 的压缩率。要和现有系统比较，使用同一批数据在现有系统中的磁盘占用。

   自动创建的表没有索引，因此这里的 `index_bytes` 为 `0`。要把索引计算在内，先按生产环境的[索引](/user-guide/manage-data/data-index.md)建表再写入，并把 `sst_bytes` 和 `index_bytes` 相加。

4. 运行三类典型查询：某个服务的最近日志、关键词计数、按时间窗口聚合。

   ```sql
   SELECT ts, `level`, `message`
   FROM eval_logs
   WHERE service = 'checkout'
   ORDER BY ts DESC
   LIMIT 100;

   SELECT count(*)
   FROM eval_logs
   WHERE matches_term(`message`, 'timeout');

   SELECT
     date_bin('10 minutes'::INTERVAL, ts) AS time_window,
     service,
     count(*) AS row_count,
     approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms
   FROM eval_logs
   GROUP BY time_window, service
   ORDER BY time_window, service;
   ```

   后续执行可能命中缓存，每条查询应多运行几次。在查询前加 `EXPLAIN ANALYZE` 可以查看各算子的耗时。

5. 删除样本表：

   ```sql
   DROP TABLE eval_logs;
   ```

评估指标场景时，可以把 GreptimeDB 加为 [Prometheus remote write](/user-guide/ingest-data/for-observability/prometheus.md) 的第二个写入目标，在两套系统上运行相同的 PromQL 对比结果。集群规模的估算方法见[容量规划](/user-guide/deployments-administration/capacity-plan.md)。
