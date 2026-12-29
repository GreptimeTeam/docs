---
keywords: [评估, 压缩率, 存储占用, PoC, 性能测试]
description: 测量日志在 GreptimeDB 中压缩后的大小并运行典型查询，先使用样例数据，再换成自己的数据。
---

# 用自己的数据评估

测量日志在 GreptimeDB 中占用的空间，并运行常用的日志查询。先用样例数据对照预期结果，再换成自己的日志重复这些步骤。

## 加载样例

按[样例数据](./sample-data.md)加载 `sample` 数据库，并用 MySQL 客户端连接。`logs` 表有 10 万行日志，未压缩的 NDJSON 为 18,319,011 字节。

## 测量压缩后的大小

将内存中的数据写入磁盘，再查询表的大小：

```sql
ADMIN flush_table('logs');
```

```sql
SELECT
  sum(r.region_rows) AS row_count,
  sum(r.sst_size) AS sst_bytes,
  sum(r.index_size) AS index_bytes
FROM information_schema.region_statistics r
JOIN information_schema.tables t ON r.table_id = t.table_id
WHERE t.table_schema = database() AND t.table_name = 'logs';
```

```text varies
+-----------+-----------+-------------+
| row_count | sst_bytes | index_bytes |
+-----------+-----------+-------------+
|    100000 |    397790 |           0 |
+-----------+-----------+-------------+
```

用原始大小除以 `sst_bytes` 得到压缩率：18,319,011 / 397,790，约 46 倍。样例由脚本生成，日志内容比较规整，规划容量时应以自己的日志实测为准。

GreptimeDB 自动创建的表没有索引，所以 `index_bytes` 为 `0`。添加[索引](/user-guide/manage-data/data-index.md)后，应将两项相加。

## 运行典型查询

查询某个服务的最近日志：

```sql
SELECT ts, level, message
FROM logs
WHERE service = 'payment'
ORDER BY ts DESC
LIMIT 5;
```

```text
+-------------------------+-------+----------------------------------+
| ts                      | level | message                          |
+-------------------------+-------+----------------------------------+
| 2026-12-01 00:59:59.845 | INFO  | payment accepted order_id=409844 |
| 2026-12-01 00:59:59.525 | INFO  | payment accepted order_id=695639 |
| 2026-12-01 00:59:59.125 | INFO  | payment accepted order_id=300192 |
| 2026-12-01 00:59:58.805 | INFO  | payment accepted order_id=907955 |
| 2026-12-01 00:59:58.405 | INFO  | payment accepted order_id=882924 |
+-------------------------+-------+----------------------------------+
```

按关键词搜索：

```sql
SELECT count(*) FROM logs WHERE matches_term(message, 'timeout');
```

```text
+----------+
| count(*) |
+----------+
|      326 |
+----------+
```

每 10 分钟统计一次行数和 p95 延迟。从 00:20 开始的窗口可以看到支付超时：

```sql
SELECT
  date_bin('10 minutes'::INTERVAL, ts) AS time_window,
  count(*) AS row_count,
  round(approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms)) AS p95_ms
FROM logs
WHERE service = 'payment'
GROUP BY time_window
ORDER BY time_window;
```

```text
+---------------------+-----------+--------+
| time_window         | row_count | p95_ms |
+---------------------+-----------+--------+
| 2026-12-01 00:00:00 |      1666 |    163 |
| 2026-12-01 00:10:00 |      1667 |    164 |
| 2026-12-01 00:20:00 |      1667 |   3142 |
| 2026-12-01 00:30:00 |      1666 |    162 |
| 2026-12-01 00:40:00 |      1667 |    163 |
| 2026-12-01 00:50:00 |      1667 |    162 |
+---------------------+-----------+--------+
```

后续执行可能命中缓存，每条查询应多运行几次。在查询前加 `EXPLAIN ANALYZE` 可以查看各算子的耗时。

## 换成自己的日志

1. 导出一份有代表性的日志，保存为 `my-logs.ndjson`，每行一个 JSON 对象，格式如下：

   ```json
   {"ts":1796083200000,"service":"payment","level":"INFO","message":"payment accepted","duration_ms":87.0}
   {"ts":1796083201000,"service":"payment","level":"ERROR","message":"provider timeout","duration_ms":3000.5,"trace_id":"abc123"}
   ```

   - 每行都要有时间字段。只要有一行缺少，整个请求都会被拒绝。
   - 同一字段在各行中的类型要一致。数值可能带小数时，整数也写成 `87.0`。
   - 其他字段可以不同，缺少的字段查询时为 `NULL`。

   如果先用几行数据检查格式，应写入另一张表，避免影响后面的行数和大小。

   记录行数和字节数：

   ```shell
   wc -l -c my-logs.ndjson
   ```

2. 写入数据。将 `ts` 换成自己的时间字段名，将 `ms` 换成对应的单位。ISO 8601 等其他格式参见 [`custom_time_index`](/reference/pipeline/built-in-pipelines.md#自定义时间索引列)。

   ```shell
   gzip -c my-logs.ndjson |
     curl "http://localhost:4000/v1/ingest?db=public&table=my_logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms" \
       -H "Content-Type: application/x-ndjson" -H "Content-Encoding: gzip" --data-binary @-
   ```

   HTTP 请求体默认上限为 64 MB，文件更大时拆分后依次写入。

3. 连接 `public` 数据库，将本页查询中的表名换成 `my_logs`，列名换成自己的字段名后执行。行数应与第 1 步一致。

4. 与现有系统比较时，使用同一批日志在现有系统中的磁盘占用。完成后删除表：

   ```sql no-run
   DROP TABLE my_logs;
   ```

已有 Parquet、CSV 或 ORC 文件时，可以[直接查询文件](/user-guide/query-data/query-external-data.md)，也可以先建表，再用 [`COPY FROM`](/reference/sql/copy.md#copy-from) 导入。

评估指标场景时，可以把 GreptimeDB 加为 [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md) 的第二个写入目标，在两套系统上运行相同的 PromQL 对比结果。集群规模的估算方法见[容量规划](/user-guide/deployments-administration/capacity-plan.md)。
