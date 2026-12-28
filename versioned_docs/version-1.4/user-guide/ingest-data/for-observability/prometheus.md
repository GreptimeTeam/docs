---
keywords: [Prometheus, integration, remote write, data model, efficiency]
description: Guide to integrating Prometheus with GreptimeDB for long-term storage, including configuration, data model mapping, and efficiency improvements.
---

# Prometheus

GreptimeDB can serve as a long-term storage solution for Prometheus,
providing a seamless integration experience.

## Remote write configuration

### Prometheus configuration file

To configure Prometheus with GreptimeDB,
update your [Prometheus configuration file](https://prometheus.io/docs/prometheus/latest/configuration/configuration/#configuration-file) (`prometheus.yml`) as follows:

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public
# Uncomment and set credentials if authentication is enabled
#  basic_auth:
#    username: greptime_user
#    password: greptime_pwd

remote_read:
- url: http://localhost:4000/v1/prometheus/read?db=public
# Uncomment and set credentials if authentication is enabled
#  basic_auth:
#    username: greptime_user
#    password: greptime_pwd
```

- The host and port in the URL represent the GreptimeDB server. In this example, the server is running on `localhost:4000`. You can replace it with your own server address. For the HTTP protocol configuration in GreptimeDB, please refer to the [protocol options](/user-guide/deployments-administration/configuration/protocols.md).
- The `db` parameter in the URL represents the database to which we want to write data. It is optional. By default, the database is set to `public`.
- `basic_auth` is the authentication configuration. Fill in the username and password if GreptimeDB authentication is enabled. Please refer to the [authentication document](/user-guide/deployments-administration/authentication/overview.md).

To disable GreptimeDB's WAL for Remote Write requests, set the `x-greptime-insert-skip-wal` header to `true`:

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public
  headers:
    x-greptime-insert-skip-wal: "true"
```

This header applies to Remote Write 1.0 and 2.0, including writes batched by GreptimeDB.
When WAL is disabled, unflushed data is lost if the process restarts.
See [Disable WAL for a single write request](/user-guide/protocols/http.md#disable-wal-for-a-single-write-request) for details.

### Check that data arrives

Restart Prometheus or reload its configuration. GreptimeDB creates one table for each metric when the first samples arrive. Query `up`, which Prometheus writes for every scrape target, in the database set in the URL:

```sql
SELECT * FROM up ORDER BY greptime_timestamp DESC LIMIT 2;
```

```text varies
+-------------------------+----------------+----------------+------------+
| greptime_timestamp      | greptime_value | instance       | job        |
+-------------------------+----------------+----------------+------------+
| 2026-12-28 04:41:59.710 |              1 | localhost:9090 | prometheus |
| 2026-12-28 04:41:57.706 |              1 | localhost:9090 | prometheus |
+-------------------------+----------------+----------------+------------+
```

If the table does not exist, look for `remote` in the Prometheus log. A failed request includes the URL and the error that GreptimeDB returned.

### Remote Read label matching

Starting with v1.3.1, Prometheus Remote Read requires label columns to have a string type. Timestamp and sample-value columns are exempt. Requests fail if the table contains other non-string columns.

Regular expressions match the entire label value: `job=~"api"` matches `api`, but not `api-server`. Use `job=~".*api.*"` for a substring match. Missing label columns and NULL label values match as empty strings. For example, `label=""` and `label=~".*"` can match missing or NULL labels, while `label!=""` excludes them.

### Native histograms

GreptimeDB accepts native histograms through Prometheus Remote Write 2.0 by default,
without an additional GreptimeDB configuration option. Remote Write 1.0 requests
containing native histograms are rejected.

Prometheus uses Remote Write 1.0 by default. To send native histograms that Prometheus
has collected, configure Remote Write 2.0 and enable native histogram sending in
`prometheus.yml`:

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public
  protobuf_message: io.prometheus.write.v2.Request
  send_native_histograms: true
```

Set `send_native_histograms: true` explicitly. Selecting the v2 message format alone
does not enable native histogram sending. Prometheus scrapes native histograms only
when `scrape_native_histograms: true` is set in the global or scrape config. See the
[Prometheus native histogram documentation](https://prometheus.io/docs/specs/native_histograms/#remote-write--remote-read).

Prometheus Remote Read returns native histograms in a `SAMPLES` response when the selected value field is a native histogram. Leave `accepted_response_types` empty or include `SAMPLES`. Requests that accept only `STREAMED_XOR_CHUNKS` fail. PromQL can also query these histograms.

Remote Read selects the only field in a table, or `greptime_value` if there are multiple fields. The value must be a `Float64` or a native histogram. All columns except this field and the time index must be strings. Query the logical metric table for histogram samples.

New Parquet physical tables created automatically by the Metric Engine include a native histogram field alongside the float field. Use separate metric names for floats and histograms. Each logical metric has one sample type.

### Write to Narthex

To try the experimental Narthex format, leave `prom_store.with_metric_engine = true` and create a separate database with `CREATE DATABASE narthex_demo`. Start with float samples.

```yaml
remote_write:
  - url: "http://localhost:4000/v1/prometheus/write?db=narthex_demo&experimental_narthex=true"
```

The first write creates a physical table with `sst_format = 'narthex'`. The request fails if it targets an existing Parquet physical table. The automatically created Narthex table has a single float value field and cannot add a second field for native histograms. See [Native PromQL](/user-guide/query-data/promql.md#native-promql) to query the new database.

Narthex is available only for Metric Engine physical tables, and a Narthex physical table has exactly one value field, which must be a nullable `DOUBLE` or native histogram column. `CREATE TABLE` fails for other types or a `NOT NULL` value field. To choose the table name or table options, create the physical table before ingestion and select it with the [`physical_table` parameter](#improve-efficiency-by-using-metric-engine). Writes to an existing Narthex physical table do not need `experimental_narthex=true`.

```sql
CREATE TABLE narthex_demo.narthex_metrics (
    greptime_timestamp TIMESTAMP(3) TIME INDEX,
    greptime_value DOUBLE
) ENGINE = metric
WITH (physical_metric_table = '', sst_format = 'narthex');
```

```yaml
remote_write:
  - url: "http://localhost:4000/v1/prometheus/write?db=narthex_demo&physical_table=narthex_metrics"
```

Logical tables on a Narthex physical table support SQL `INSERT` and queries like other metric tables. The Narthex format is experimental and can change incompatibly between releases. You might need to export and reingest a table that an earlier build wrote.

### Grafana Alloy configuration file

If you are using Grafana Alloy, configure the remote write endpoint in the Alloy configuration file (`config.alloy`). For more information, refer to the [Alloy documentation](alloy.md#prometheus-remote-write).

### Vector configuration file

If you use Vector, configure Remote Write in Vector's configuration file (vector.toml). For more information, see the [Vector documentation](vector.md#using-prometheus-remote-write-protocol).

## Data Model

In the [data model](/user-guide/concepts/data-model.md) of GreptimeDB, data is organized into tables with columns for tags, time index, and fields.
GreptimeDB can be thought of as a multi-value data model,
automatically grouping multiple Prometheus metrics into corresponding tables.
This allows for efficient data management and querying.

![Data Model](/PromQL-multi-value-data-model.png)

When the metrics are written into GreptimeDB by remote write endpoint, they will be transformed as
follows:

| Sample Metrics | In GreptimeDB             | GreptimeDB Data Types |
| -------------- | ------------------------- | --------------------- |
| Name           | Table (Auto-created) Name | String                |
| Float value    | Column (Field)            | Double                |
| Native histogram | Column (Field)          | Struct                |
| Timestamp      | Column (Time Index)       | Timestamp             |
| Label          | Column (Tag)              | String                |

For example, the following Prometheus metric:

```txt
prometheus_remote_storage_samples_total{instance="localhost:9090", job="prometheus",
remote_name="648f0c", url="http://localhost:4000/v1/prometheus/write"} 500
```

will be transformed as a row in the table `prometheus_remote_storage_samples_total`：

| Column             | Value                                       | Column  Data  Type |
| :----------------- | :------------------------------------------ | :----------------- |
| instance           | localhost:9090                              | String             |
| job                | prometheus                                  | String             |
| remote_name        | 648f0c                                      | String             |
| url                | `http://localhost:4000/v1/prometheus/write` | String             |
| greptime_value     | 500                                         | Double             |
| greptime_timestamp | The sample's unix timestamp                 | Timestamp          |


## Improve efficiency by using metric engine

The Prometheus remote writing always creates a large number of small tables.
These tables are classified as logical tables in GreptimeDB.
However, having a large number of small tables can be inefficient for both data storage and query performance.
To address this, GreptimeDB introduces the [metric engine](/contributor-guide/datanode/metric-engine.md) feature,
which stores the data represented by the logical tables in a single physical table.
This approach reduces storage overhead and improves columnar compression efficiency.

The metric engine is enabled by default in GreptimeDB,
and you don't need to specify any additional configuration.
By default, the physical table used is `greptime_physical_table`.
If you want to use a specific physical table, you can specify the `physical_table` parameter in the remote write URL.
If the specified physical table doesn't exist, it will be automatically created.

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public&physical_table=greptime_physical_table
```


Data is stored in the physical table,
while queries are performed on logical tables to provide an intuitive view from a metric perspective.
For instance, when successfully writing data, you can use the following command to display the logical tables:

```sql
show tables;
```

```sql
+---------------------------------------------------------------+
| Tables                                                        |
+---------------------------------------------------------------+
| prometheus_remote_storage_enqueue_retries_total               |
| prometheus_remote_storage_exemplars_pending                   |
| prometheus_remote_storage_read_request_duration_seconds_count |
| prometheus_rule_group_duration_seconds                        |
| ......                                                        |
+---------------------------------------------------------------+
```

The physical table itself can also be queried.
It contains columns from all the logical tables,
making it convenient for multi-join analysis and computation.

To view the schema of the physical table, use the `DESC TABLE` command:

```sql
DESC TABLE greptime_physical_table;
```

The physical table includes all the columns from the logical tables:

```sql
+--------------------+----------------------+------+------+---------+---------------+
| Column             | Type                 | Key  | Null | Default | Semantic Type |
+--------------------+----------------------+------+------+---------+---------------+
| greptime_timestamp | TimestampMillisecond | PRI  | NO   |         | TIMESTAMP     |
| greptime_value     | Float64              |      | YES  |         | FIELD         |
| __table_id         | UInt32               | PRI  | NO   |         | TAG           |
| __tsid             | UInt64               | PRI  | NO   |         | TAG           |
| device             | String               | PRI  | YES  |         | TAG           |
| instance           | String               | PRI  | YES  |         | TAG           |
| job                | String               | PRI  | YES  |         | TAG           |
| error              | String               | PRI  | YES  |         | TAG           |
...
```

You can use the `SELECT` statement to filter data from the physical table as needed.
For example, you can filter data based on the `device` condition from logical table A and the `job` condition from logical table B:

```sql
SELECT *
FROM greptime_physical_table
WHERE greptime_timestamp > '2024-08-07 03:27:26.964000'
  AND device = 'device1'
  AND job = 'job1';
```

### GreptimeDB cluster with metric engine

If you are using GreptimeDB cluster for Prometheus remote write, you may notice
that only 1 datanode taking all the workload and other datanodes receives no
traffic. This is because with default settings, there is only 1 metric engine
physical table, and only 1 partition(region) in that table. The datanode that
serves the partition will take all the data ingestion.

Why we are not creating more partitions by default? [GreptimeDB's table
partition](/user-guide/deployments-administration/manage-data/table-sharding.md)
is based pre-configured partition columns. However, in Prometheus ecosystem,
there is no common column (label, as in Prometheus) that is suitable for good
partition rules.

To fix this, we recommend you to define your own partition rule based on your
data model. For example, it can be `namespace` if your are monitoring a
kubernetes cluster. The partition columns should have enough cardinality to
divide data. Also we recommend you to create 2x-3x partitions on initial
datanode count, so when you scaling more datanodes in your cluster, just migrate
those partitions to new ones.

An example DDL of partitioned physical table based on `namespace` label:

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    namespace STRING PRIMARY KEY,
    TIME INDEX (greptime_timestamp),
)
PARTITION ON COLUMNS (namespace) (
  namespace <'g',
  namespace >= 'g' AND namespace < 'n',
  namespace >= 'n' AND namespace < 't',
  namespace >= 't'
)
ENGINE = metric
with (
    "physical_metric_table" = "",
);
```

Note that you won't have need add all possible *PRIMARY KEY* (label) here,
metric engine will add them automatically. Only labels you use for partitioning
are required to be defined ahead of time.

## Special labels for ingestion options

:::warning Experimental Feature
This experimental feature may contain unexpected behavior, have its functionality change in the future.
:::

Normally, the complete dataset of a remote write request is ingested into the database under the same option, for example, a default physical table with metric engine enabled.
All the logical tables (i.e, the metrics) is backed with the same physical table, even when the number of metrics grows.
It's probably fine for data ingestion. However, this set-up might slow down the query speed if you just want to query for a small group of metrics, but the database have to scan the complete dataset because they are all in the same physical table.

If you can foresee a large data volume and incremental queries upon a small group of metrics each time, then it might be useful to split the storage during the ingestion to reduce the query overhead later. This fine-grade level of control can be achieved using ingest options for each metric within a remote request.

GreptimeDB supports special labels.
These labels (along with their values) turn into ingest options during the parsing phase, allowing each individual metric within a request to be more precisely controlled.
The labels are not mutually exclusive, so they can be combined together to produce more versatile controlling.

Here is a representative diagram of special labels for a metric. Note this is not the actual data model of a metric.
| `__name__`         | `x_greptime_database`   | `x_greptime_physical_table`   | `pod_name_label`      | `__normal_label_with_underscore_prefix__`   | `timestamp`               | `value`   |
|--------------------|-------------------------|-------------------------------|-----------------------|---------------------------------------------|---------------------------|-----------|
| `some_metric_name` | `public`                | `p_1`                         | `random_k8s_pod_name` | `true`                                      | `2025-06-17 16:31:52.000` | `12.1`    |

The special labels you see above are just normal valid labels in Prometheus.
GreptimeDB recognizes some of the label names and turns them into ingest options.
It's much like the custom HTTP headers, where you just set a valid HTTP header and its value to indicate following operations, only the header pair means nothing outside your program.

Here is a list of supported label names:
- `x_greptime_database`
- `x_greptime_physical_table`

### Setting labels

How to set labels to the metrics is very dependent on the tools (or code) that collects the metrics and send them over to the database.

If you're using Prometheus to scrape metrics from the source and send them to GreptimeDB using remote write, you can add `external_labels` in the global config.
Refer to the [docs](https://prometheus.io/docs/prometheus/latest/configuration/configuration/#configuration-file) here.
It's the same for other collecting tools. You may have to find the relevant configuration for your tool of choice.

### `x_greptime_database`

This option decides which database the metric goes into. Note, the database should be created in advance(for instance, using `create database xxx` SQL).

Metrics from the same tech stack can have same metric names.
For example, if you have two Kubernetes clusters with very different content, and you deploy a single collector on both clusters, they will generate metrics with same names but with different labels or values.
If the metrics are collected and ingested into the same database, then on a Grafana dashboard you will have to manually set every label selection on every diagram to view the two clusters' metrics separately. This can be very tedious and painful.

In this case, you might want to store the metrics on different databases during ingestion and use two dashboards to view the metrics separately.

### `x_greptime_physical_table`

If the metric is storing using the metric engine, then there is a physical table behind each metric's logical table.
By default, all metrics using the same physical table.
With the number of the metrics growing, this physical table becomes a super wide table.
If the metric frequency is different, then the table will be sparse.
Finding a certain metric or a certain label in the complete metrics dataset would be very time-consuming since the database have to scan all the 'irrelevant' data.

In this case, you might want to split the metrics into different physical tables to ease the pressure on a single physical table.
It can also be helpful to group metrics by their frequency.

Note, each metric's logical table is bound to a physical table upon creation.
So setting different physical table for the same metric within the same database won't work.

## Using pipeline in remote write

GreptimeDB supports using a pipeline to process Prometheus remote write requests.
You can simply set the HTTP header `x-greptime-pipeline-name` to the target pipeline name to enable pipeline processing.

Here is a very simple pipeline configuration, using `vrl` processor to add a `source` label to each metric:
```YAML
version: 2
processors:
  - vrl:
      source: |
        .source = "local_laptop"
        .

transform:
  - field: greptime_timestamp
    type: time, ms
    index: timestamp
```

The result looks something like this
```
mysql> select * from `go_memstats_mcache_inuse_bytes`;
+----------------------------+----------------+--------------------+---------------+--------------+
| greptime_timestamp         | greptime_value | instance           | job           | source       |
+----------------------------+----------------+--------------------+---------------+--------------+
| 2025-07-11 07:42:03.064000 |           1200 | node_exporter:9100 | node-exporter | local_laptop |
| 2025-07-11 07:42:18.069000 |           1200 | node_exporter:9100 | node-exporter | local_laptop |
+----------------------------+----------------+--------------------+---------------+--------------+
2 rows in set (0.01 sec)
```

You can refer to the [pipeline's documentation](/user-guide/logs/use-custom-pipelines.md) for more details.

## Performance tuning

### Batching mode

When the metric engine is enabled, GreptimeDB supports a batching mode for Prometheus Remote Write
that reduces per-request overhead and improves ingestion throughput.
In batching mode, incoming rows are accumulated and flushed to the metric engine in larger batches.

Batching mode is **disabled by default**.
Configure Prometheus Remote Write through metric-engine logical-table batching. See [Server-side write batching](/user-guide/deployments-administration/performance-tuning/write-batching.md#metric-engine-logical-table-batching).

### Request timeout and retries

When [`http.timeout`](/user-guide/deployments-administration/configuration/protocols.md) is set to a non-zero duration and a remote write request to `/v1/prometheus/write` exceeds it,
GreptimeDB responds with `504 Gateway Timeout` instead of `408 Request Timeout`.
Prometheus and other remote write senders retry on `5xx` responses,
so a timed-out request is retried automatically instead of being dropped.

For batching acknowledgment and HTTP timeout behavior, see [Server-side write batching](/user-guide/deployments-administration/performance-tuning/write-batching.md#request-acknowledgment-and-http-timeouts).

### Customized physical table

By default, the metric engine will automatically create a physical table named `greptime_physical_table` if it does not already exist. For performance optimization, you may choose to create a physical table with customized configurations.

### Byte-stream-split encoding for float fields

Create this table before sending data to it. If the default physical table already exists, choose a new physical table name and route remote writes to it; this example does not change an existing table.

If floating-point fields dominate the data you store, you can create a custom physical table with the [`experimental_sst_float_field_encoding`](/reference/sql/create.md#table-options) table option set to `byte_stream_split`:

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    TIME INDEX (greptime_timestamp)
)
ENGINE = metric
WITH (
    "physical_metric_table" = "",
    "experimental_sst_float_field_encoding" = "byte_stream_split"
);
```

The encoding groups the bytes of each floating-point value by byte position before compression, which can reduce the size of the SST files that store metrics and the I/O needed to read float columns. It applies to every `FLOAT`/`DOUBLE` field column of the physical table, not only `greptime_value`, and never to tag or timestamp columns. It is a Mito table option, so it is not limited to the metric engine.

The option is opt-in: `default` keeps the existing writer behavior, stored values and query results are unchanged, and SST files written with either encoding can be read. Whether it reduces storage and I/O depends on your data distribution and compression setup, and latency can change in either direction; data that already compresses well may not benefit, so benchmark your workload before enabling it in production. This experimental option is set only when the physical table is created: it cannot be switched back to `default` on that table because `ALTER TABLE` does not support it. To use the default encoding for newly created metrics, create another physical table without this option and point their Remote Write requests to it. Existing logical metric tables remain associated with their original physical table: changing the URL does not move their data or switch their encoding. SSTs written with either encoding remain readable. The `x-greptime-hints` remote-write header does not set this physical table option. If you use a different physical table name, pass it in the `physical_table` parameter of the remote write URL; the example above uses the default name, so no URL change is needed.

### Enable skipping index

By default, the metric engine won't create indexes for columns. You can enable it by setting the `index.type` to `skipping`.

Create a physical table with a skipping index; all automatically added columns will have this index applied.

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    TIME INDEX (greptime_timestamp),
)
engine = metric
with (
    "physical_metric_table" = "",
    "index.type" = "skipping"
);
```
For more configurations, please refer to the [create table](/reference/sql/create.md#create-table) section.

## VictoriaMetrics remote write

VictoriaMetrics slightly modified Prometheus remote write protocol for better
compression. The protocol is automatically enabled when you are using `vmagent`
to send data to a compatible backend.

GreptimeDB has this variant supported, too. Just configure GreptimeDB's remote
write url for `vmagent`. For example, if you have GreptimeDB installed locally:

```shell
vmagent -remoteWrite.url=http://localhost:4000/v1/prometheus/write
```

## Metric table timestamp precision

Metric physical-table time indexes support `TIMESTAMP(0)`, `TIMESTAMP(3)`, `TIMESTAMP(6)`, and `TIMESTAMP(9)` for seconds, milliseconds, microseconds, and nanoseconds.
Automatically created physical tables use millisecond precision. For another precision, create the physical table before ingestion and select it with `physical_table`:

```sql
CREATE TABLE metrics_ns (
    greptime_timestamp TIMESTAMP(9) TIME INDEX,
    greptime_value DOUBLE
) ENGINE = metric
WITH (physical_metric_table = '');
```

Automatically created logical tables inherit the physical table's time-index precision. Ingestion converts timestamps to the target table's precision; conversion to a lower precision truncates the sub-unit portion.
Prometheus source timestamps have millisecond precision. OTLP metric nanosecond timestamps can be retained by pre-creating a physical table with nanosecond precision.
