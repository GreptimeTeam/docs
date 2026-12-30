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

To try the experimental Narthex format, leave `prom_store.with_metric_engine = true` and create a separate database with `CREATE DATABASE narthex_demo`.

```yaml
remote_write:
  - url: "http://localhost:4000/v1/prometheus/write?db=narthex_demo&experimental_narthex=true"
```

The first write creates a physical table with `sst_format = 'narthex'`. The request fails if it targets an existing Parquet physical table. See [Native PromQL](/user-guide/query-data/promql.md#native-promql) to query the new database.

The automatically created Narthex table stores float samples. When the first native histogram arrives, GreptimeDB creates a second physical table for histograms, named after the first with the suffix `_metrics_native_histogram`, such as `greptime_physical_table_metrics_native_histogram`. If the float table already exists, the histogram table copies its compaction options and its TTL, except `ttl = 'instant'`. If histograms arrive first, there is no float table to copy from. The two tables are independent after creation, so set the retention of the histogram table separately:

```sql
ALTER TABLE narthex_demo.greptime_physical_table_metrics_native_histogram SET 'ttl' = '30d';
```

To customize the physical table, [choose a storage format](/user-guide/deployments-administration/manage-data/metric-engine.md#choose-a-storage-format) and create the table before sending data. For an existing Narthex table, specify `physical_table` in the URL. You can omit `experimental_narthex=true`.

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

The experimental Narthex format may change between releases. You may need to export and reingest older data.

### Grafana Alloy configuration file

If you are using Grafana Alloy, configure the remote write endpoint in the Alloy configuration file (`config.alloy`). For more information, refer to the [Alloy documentation](alloy.md#prometheus-remote-write).

### Vector configuration file

If you use Vector, configure Remote Write in Vector's configuration file (vector.toml). For more information, see the [Vector documentation](vector.md#using-prometheus-remote-write-protocol).

## Data Model

In the [data model](/user-guide/concepts/data-model.md) of GreptimeDB, data is organized into tables with columns for tags, time index, and fields.
Each Prometheus metric is written to its own table, named after the metric. You can query the table with PromQL or SQL.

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

## Improve efficiency by using Metric Engine

Prometheus Remote Write uses the [Metric Engine](/user-guide/deployments-administration/manage-data/metric-engine.md) by default. GreptimeDB creates a logical table for each metric and stores the data in a shared physical table named `greptime_physical_table`.

To use a different physical table for new metrics, set `physical_table` in the Remote Write URL. GreptimeDB creates the table if it does not exist.

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public&physical_table=prom_metrics
```

After the first write, use `SHOW TABLES` to list the tables. Query a metric by its name. To inspect the columns shared by the metrics, run `DESC TABLE prom_metrics`.

### GreptimeDB cluster with Metric Engine

By default, a physical table has 16 hash partitions, and all time series of a metric go to the same partition. To use a different layout, [choose a partitioning strategy](/user-guide/deployments-administration/manage-data/metric-engine.md#partition-a-physical-table) before sending data.

For example, if writes are distributed evenly across Kubernetes namespaces, you can partition a Parquet physical table by the `namespace` label. To use the URL above, create `prom_metrics` before the first write.

```sql
CREATE TABLE prom_metrics (
    greptime_timestamp TIMESTAMP(3) TIME INDEX,
    greptime_value DOUBLE,
    namespace STRING PRIMARY KEY
)
PARTITION ON COLUMNS (namespace) (
    namespace < 'g',
    namespace >= 'g' AND namespace < 'n',
    namespace >= 'n' AND namespace < 't',
    namespace >= 't'
)
ENGINE = metric
WITH (physical_metric_table = 'true');
```

You only need to declare labels used in the partition rules. The Metric Engine adds other labels automatically.

## Special labels for ingestion options

Use special labels to route individual metrics in the same Remote Write request to different databases or physical tables. You can combine both labels, as in the following example.

| `__name__`         | `x_greptime_database`   | `x_greptime_physical_table`   | `pod_name_label`      | `__normal_label_with_underscore_prefix__`   | `timestamp`               | `value`   |
|--------------------|-------------------------|-------------------------------|-----------------------|---------------------------------------------|---------------------------|-----------|
| `some_metric_name` | `public`                | `p_1`                         | `random_k8s_pod_name` | `true`                                      | `2025-06-17 16:31:52.000` | `12.1`    |

GreptimeDB interprets `x_greptime_database` and `x_greptime_physical_table` as ingestion options.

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

Use this label to select a physical table for a new metric. For example, you can group metrics by how often you collect them. Once a metric exists in a database, changing this label does not move it to another physical table.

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

Create the physical table before the first write to customize its settings. If `greptime_physical_table` already exists, use a new table name in the following examples and set `physical_table` in the Remote Write URL for new metrics.

### Byte-stream-split encoding for float fields

If most of your data consists of floating-point samples, try [byte-stream-split encoding](/reference/sql/create.md#create-a-table-with-byte-stream-split-float-encoding) to reduce storage and read I/O.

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

This experimental option applies to all `FLOAT` and `DOUBLE` fields in the physical table. You can set it only when you create the table. Neither `ALTER TABLE` nor the `x-greptime-hints` header can change it.

### Enable skipping index

To create skipping indexes on tag columns added automatically during ingestion, set `index.type` to `skipping` when you [create the physical table](/reference/sql/create.md#create-a-physical-table-with-enable-skipping-index-for-columns).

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
Automatically created physical tables use millisecond precision by default. To change the default for new tables, set [`auto_create_physical_table_timestamp_unit`](/user-guide/deployments-administration/configuration/protocols.md). To choose a precision for a single table, create it before ingestion and select it with `physical_table`.

```sql
CREATE TABLE metrics_ns (
    greptime_timestamp TIMESTAMP(9) TIME INDEX,
    greptime_value DOUBLE
) ENGINE = metric
WITH (physical_metric_table = '');
```

Automatically created logical tables inherit the physical table's time-index precision. Ingestion converts timestamps to the target table's precision; conversion to a lower precision truncates the sub-unit portion.
Prometheus source timestamps have millisecond precision. OTLP metric nanosecond timestamps can be retained by pre-creating a physical table with nanosecond precision.
