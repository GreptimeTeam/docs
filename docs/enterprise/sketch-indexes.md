---
keywords: [GreptimeDB Enterprise, sketch indexes, HLL, KLL, MG, quantiles, frequent values]
description: Use SQL to estimate distinct counts, quantiles, ranks, and frequent values in each Region from sketch indexes.
---

# Query Data Distributions with Sketch Indexes

The `estimate_*` table functions in GreptimeDB Enterprise read sketch indexes in SST files without scanning the raw data. If `request_log` has an HLL index on `host`, the following query estimates the number of distinct hosts in each Region over the last hour:

```sql
SELECT region_id, status, distinct_count
FROM estimate_distinct_count('request_log', 'host', '1 hour'::INTERVAL);
```

## Supported functions

| Function | Required index | Description |
| --- | --- | --- |
| `estimate_distinct_count` | HLL | Estimates the number of distinct non-NULL values. |
| `estimate_quantiles` | KLL | Estimates the value at each requested quantile. |
| `estimate_rank` | KLL | Estimates the fraction of values `< x` and the fraction `<= x` for a given threshold `x`. |
| `estimate_frequent_values` | MG | Returns frequent values and bounds on their counts. |

Querying a Mito table requires `SELECT` on the table. Querying a Metric Engine physical table requires `SELECT` on all tables in the database. A grant on the physical table alone is not sufficient. Results cover all logical tables that share the physical table. These functions cannot query individual logical tables.

## Create sketch indexes

### New table

The following example creates a request log in the `public` database. The `host` column has separate indexes for distinct counts and frequent values. Both latency queries use the same KLL index on `latency_ms`.

```sql
CREATE TABLE request_log (
    ts TIMESTAMP(3) TIME INDEX,
    host STRING HLL INDEX MG INDEX,
    latency_ms BIGINT KLL INDEX,
    PRIMARY KEY (host)
) WITH ('index.sketch.time_window' = '5m');
```

<details>
  <summary>Insert the sample data for the following queries</summary>

Run these statements in UTC. Call `FLUSH_TABLE` after each batch, then run `COMPACT_TABLE` to produce two SST files for the sampling example. You don't need these commands to query an existing index.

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

### Existing table

If `request_log` already exists but `latency_ms` has no KLL index, add one with `ALTER TABLE`. Skip this step if you created the example table above.

```sql
ALTER TABLE request_log MODIFY COLUMN latency_ms SET KLL INDEX;
```

If the table definition lacks the required index on the column, the query fails during SQL planning. After you add the index, queries over existing SST files can still return `incomplete_coverage` and a `NULL` estimate. Neither `ALTER TABLE` nor `ADMIN BUILD_INDEX` builds the new sketch index on those files.

To build the index, rewrite the SST files without specifying a new compaction window size:

```sql
ADMIN COMPACT_TABLE('public.request_log', 'strict_window');
```

See [Limit manual compaction to a time range](/user-guide/deployments-administration/manage-data/compaction.md#limit-manual-compaction-to-a-time-range).

## Query the data distribution

The following examples use the same ten requests from 00:00 to 00:10 UTC on January 1, 2025. The example table has one Region.

### Approximate distinct count

Estimate how many hosts handled requests:

```sql
SELECT region_id, status, distinct_count
FROM estimate_distinct_count('request_log', 'host',
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00');
```

The estimate is approximately 2 (`host-a` and `host-b`). For a table with multiple Regions, the same host can appear in more than one Region. Adding the estimates can overcount hosts.

### Estimate quantiles

Pass an array of fractions from 0 to 1, inclusive. For example, query P50 and P90 latency in milliseconds:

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

P50 is 200 ms and P90 is 400 ms. Both rows describe the same ten requests. Two have no latency value, so the quantiles and ranks use the eight non-NULL values.

### Estimate the quantile rank

The following query estimates the fraction of requests that took more than 200 ms:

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

`fraction_lt` is the fraction below 200 ms. `fraction_le` also includes requests that took exactly 200 ms. Here, 25% took more than 200 ms (`1 - fraction_le`). If 200 ms also counts as a timeout, use `1 - fraction_lt` instead. The timeout rate is then 75%.

### Find frequent values

Find the host that handled the most requests. The third argument sets the maximum number of values to return per Region.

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

`lower_count` and `upper_count` are the lower and upper bounds on the number of occurrences. Both are 8, so `host-a` handled 8 of the 10 requests. `NULL` can also be a frequent value.

## Specify a time range

All four functions accept either a duration or two timestamps. The sketch window defaults to five minutes (`index.sketch.time_window`).

- `'1 hour'::INTERVAL` selects the most recent complete windows totaling one hour. At 10:03 with five-minute windows, the query covers 09:00 to 10:00. The duration must be a positive multiple of the window size.
- Two timestamps specify a range that includes the start and excludes the end. Both timestamps must align with window boundaries.

Select `window_start` and `window_end` to see the actual range.

## Query a single Region

By default, the functions return results for each Region in the table. To query one Region, replace `4398046511104` with a `region_id` from the distinct count query:

```sql
SELECT status, distinct_count
FROM estimate_distinct_count('request_log', 'host',
    TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-01-01 00:10:00',
    region_id => 4398046511104);
```

## Sample SST files

Use `sample_files` to limit how many SST files to read per Region. The function samples files, not rows. The optional `sample_seed` defaults to `0` and requires `sample_files`.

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

The query selected one of two eligible files. Its index represents five rows. With `population = 'sampled_files'`, `available` means the index covers the sample. The function does not extrapolate to the other files. Without sampling, `population` is `all_eligible_files`.

## Results and limitations

Check `status` for each Region before using an estimate:

| Status | Meaning |
| --- | --- |
| `available` | The index covers the selected files. A quantile can still be `NULL` if all values are `NULL`. |
| `empty` | The index represents no rows in the time range. Check the timestamps and whether the data has reached SST files. |
| `incomplete_coverage` | At least one selected file lacks a usable index. Without sampling, `candidate_files` and `sampled_files` are `NULL`. |
| `not_configured` | The table definition includes the required index, but the Region does not have it configured. |
| `unavailable` | The function could not read the Region's index. |

The functions exclude data still in the memtable. `represented_rows` counts rows represented by the index and can include records that were later overwritten or deleted. When a query returns multiple quantiles or frequent values, count `represented_rows` only once per Region. For an exact count of visible rows, query the table directly.
