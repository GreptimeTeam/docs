---
keywords: [GreptimeDB Enterprise, sketch 索引, HLL, KLL, MG, 分位数, 高频值]
description: 使用 SQL 查询 sketch 索引，估算每个 Region 中不同值的数量、分位数、分位排名和高频值。
---

# 使用 sketch 索引查询数据分布

GreptimeDB Enterprise 的 `estimate_*` 表函数直接读取 SST 文件中的 sketch 索引，无需扫描原始数据。例如，如果 `request_log` 表的 `host` 列已有 HLL 索引，可以用以下语句估算最近一小时内每个 Region 中不同主机的数量：

```sql
SELECT region_id, status, distinct_count
FROM estimate_distinct_count('request_log', 'host', INTERVAL '1 hour');
```

## 支持的函数

| 函数 | 所需索引 | 用途 |
| --- | --- | --- |
| `estimate_distinct_count` | HLL | 对非 `NULL` 值进行近似去重计数。 |
| `estimate_quantiles` | KLL | 估算各个分位点对应的值。 |
| `estimate_rank` | KLL | 分别估算小于指定值和小于等于指定值的数据占比。 |
| `estimate_frequent_values` | MG | 查询高频值及其出现次数的上下界。 |

查询 Mito 表需要该表的 `SELECT` 权限。查询 Metric Engine 的物理表需要对所在数据库中的所有表拥有 `SELECT` 权限，仅授予该物理表的 `SELECT` 权限不足以执行查询。结果涵盖共用该物理表的所有逻辑表，不能单独查询其中一张逻辑表。

## 创建 sketch 索引

### 新建表

在 `public` 数据库中创建请求日志表。`host` 列的 HLL 和 MG 索引分别用于估算不同主机的数量和查找高频值。查询延迟分位数和分位排名只需在 `latency_ms` 列上建立一个 KLL 索引。

```sql
CREATE TABLE request_log (
    ts TIMESTAMP(3) TIME INDEX,
    host STRING HLL INDEX MG INDEX,
    latency_ms BIGINT KLL INDEX,
    PRIMARY KEY (host)
) WITH ('index.sketch.time_window' = '5m');
```

<details>
  <summary>写入后续查询所需的示例数据</summary>

以下示例使用 UTC 时间。每批数据写入后执行一次 `FLUSH_TABLE`，再执行 `COMPACT_TABLE`，生成两个 SST 文件供后续采样。查询已有索引时无需手动执行这些管理命令。

```sql
INSERT INTO request_log VALUES
    ('2025-01-01 00:00:01', 'host-a', 100),
    ('2025-01-01 00:01:00', 'host-a', 200),
    ('2025-01-01 00:05:01', 'host-a', 200),
    ('2025-01-01 00:06:00', 'host-b', 400),
    ('2025-01-01 00:07:00', 'host-a', NULL);

ADMIN FLUSH_TABLE('public.request_log');

INSERT INTO request_log VALUES
    ('2025-01-01 00:02:00', 'host-a', 200),
    ('2025-01-01 00:03:00', 'host-b', 400),
    ('2025-01-01 00:04:00', 'host-a', NULL),
    ('2025-01-01 00:08:00', 'host-a', 100),
    ('2025-01-01 00:09:00', 'host-a', 200);

ADMIN FLUSH_TABLE('public.request_log');
ADMIN COMPACT_TABLE('public.request_log', 'strict_window', 'window=300');
```

</details>

### 已有表

如果 `request_log` 表已存在，且 `latency_ms` 列没有 KLL 索引，可以用 `ALTER TABLE` 添加索引。使用上面的示例表时请跳过此步骤。

```sql
ALTER TABLE request_log MODIFY COLUMN latency_ms SET KLL INDEX;
```

如果表定义中未为目标列配置所需的索引，查询会在 SQL 规划阶段失败。添加索引后，查询已有的 SST 文件时仍可能返回 `incomplete_coverage`，估计值为 `NULL`。`ALTER TABLE` 和 `ADMIN BUILD_INDEX` 都不会为这些文件补建新的 sketch 索引。

以下命令在重写 SST 文件时构建索引，不指定新的 compaction 窗口大小：

```sql
ADMIN COMPACT_TABLE('public.request_log', 'strict_window');
```

如需指定时间范围，请参阅[限定手动 compaction 的时间范围](/user-guide/deployments-administration/manage-data/compaction.md#限定手动-compaction-的时间范围)。

## 查询数据分布

以下示例查询 2025 年 1 月 1 日 00:00 至 00:10（UTC）的 10 条请求记录。示例表只有一个 Region。

### 近似去重计数

估算处理请求的主机数量：

```sql
SELECT region_id, status, distinct_count
FROM estimate_distinct_count('request_log', 'host',
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00');
```

估计值约为 2，对应 `host-a` 和 `host-b`。如果表有多个 Region，同一台主机可能出现在多个 Region 中，直接相加会重复计数。

### 查询分位数

用数组指定一个或多个分位点，取值范围为 0 到 1，包含两端。例如，查询请求延迟的 P50 和 P90，单位为毫秒：

```sql
SELECT quantile, value, represented_rows, null_rows
FROM estimate_quantiles('request_log', 'latency_ms', ARRAY[0.5, 0.9],
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00');
```

```text
+----------+-------+------------------+-----------+
| quantile | value | represented_rows | null_rows |
+----------+-------+------------------+-----------+
| 0.5      | 200   | 10               | 2         |
| 0.9      | 400   | 10               | 2         |
+----------+-------+------------------+-----------+
```

P50 为 200 毫秒，P90 为 400 毫秒。两行结果对应同一批请求。10 条记录中有 2 条没有延迟值，分位数和分位排名都按其余 8 条计算。

### 查询分位排名

假设请求延迟超过 200 毫秒就算超时，可以用 `estimate_rank` 估算超时比例：

```sql
SELECT fraction_lt, fraction_le, 1 - fraction_le AS timeout_ratio
FROM estimate_rank('request_log', 'latency_ms', 200,
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00');
```

```text
+-------------+-------------+---------------+
| fraction_lt | fraction_le | timeout_ratio |
+-------------+-------------+---------------+
| 0.25        | 0.75        | 0.25          |
+-------------+-------------+---------------+
```

`fraction_lt` 是延迟小于 200 毫秒的请求占比，`fraction_le` 还包括延迟恰好为 200 毫秒的请求。延迟超过 200 毫秒的占 25%（`1 - fraction_le`）。如果恰好 200 毫秒也算超时，则用 `1 - fraction_lt`，结果为 75%。

### 查询高频值

查询处理请求最多的主机。第三个参数指定每个 Region 返回的高频值数量上限。

```sql
SELECT value, lower_count, upper_count
FROM estimate_frequent_values('request_log', 'host', 1,
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00');
```

```text
+--------+-------------+-------------+
| value  | lower_count | upper_count |
+--------+-------------+-------------+
| host-a | 8           | 8           |
+--------+-------------+-------------+
```

`lower_count` 和 `upper_count` 分别是出现次数的下界和上界。两者都是 8，说明 `host-a` 处理了 10 个请求中的 8 个。`NULL` 也可能是高频值。

## 指定时间范围

四个函数都支持两种时间范围写法。sketch 窗口大小由 `index.sketch.time_window` 指定，默认为 5 分钟。

- 指定时长：`INTERVAL '1 hour'` 查询最近一小时的完整窗口。例如，当前时间为 10:03，窗口为 5 分钟时，查询范围为 09:00 至 10:00。时长必须是窗口大小的正整数倍。
- 指定起止时间：时间范围包含起点，不包含终点。起止时间都必须与窗口边界对齐。

可以在 `SELECT` 中指定 `window_start` 和 `window_end`，查看实际查询范围。

## 指定 Region

默认按 Region 分别返回结果。如需查询单个 Region，请将下面的 `4398046511104` 替换为查询主机数量时返回的 `region_id`：

```sql
SELECT status, distinct_count
FROM estimate_distinct_count('request_log', 'host',
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00',
    region_id => 4398046511104);
```

## 采样查询

用 `sample_files` 指定每个 Region 最多读取多少个 SST 文件。采样单位是文件，不是行。`sample_seed` 默认为 `0`，只能和 `sample_files` 一起使用。

```sql
SELECT status, population, candidate_files, sampled_files,
       covered_files, represented_rows
FROM estimate_distinct_count('request_log', 'host',
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00',
    sample_files => 1, sample_seed => 42);
```

```text
+-----------+---------------+-----------------+---------------+---------------+------------------+
| status    | population    | candidate_files | sampled_files | covered_files | represented_rows |
+-----------+---------------+-----------------+---------------+---------------+------------------+
| available | sampled_files | 2               | 1             | 1             | 5                |
+-----------+---------------+-----------------+---------------+---------------+------------------+
```

本次查询从 2 个 SST 文件中采样了 1 个，该文件的索引覆盖了 5 条记录。此时 `population` 为 `sampled_files`，`available` 仅表示样本有完整的索引。结果不会按采样比例放大。不采样时，`population` 为 `all_eligible_files`。

## 查询结果与限制

使用估计值前，请先查看每个 Region 的 `status`：

| 状态 | 含义 |
| --- | --- |
| `available` | 所选文件的索引完整。若列值全为 `NULL`，分位数仍可能是 `NULL`。 |
| `empty` | 索引在指定时间范围内没有记录。请检查时间范围以及数据是否已写入 SST 文件。 |
| `incomplete_coverage` | 至少一个所选文件缺少可用索引。未采样时，`candidate_files` 和 `sampled_files` 为 `NULL`。 |
| `not_configured` | 表定义中已配置所需的索引，但该 Region 未配置该索引。 |
| `unavailable` | 无法读取该 Region 的索引。 |

这些函数不读取 memtable 中尚未写入 SST 文件的数据。`represented_rows` 表示索引覆盖的行数，可能包含后来被覆盖或删除的记录。一次查询返回多个分位数或高频值时，每个 Region 的 `represented_rows` 只算一次。需要精确统计当前可见的行时，请直接查询原表。
