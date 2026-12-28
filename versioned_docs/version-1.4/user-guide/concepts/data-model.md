---
keywords: [data model, unified observability data model, time index, tags, timestamps, fields, metrics, logs, traces]
description: Describes GreptimeDB's unified observability data model, including relational tables, time indexes, and Tag, Timestamp, and Field semantics.
---

# Data Model

## Model

GreptimeDB uses a unified observability data model based on relational tables with a time index and `Tag`, `Timestamp`, and `Field` column semantics. Metrics, logs, traces, and events share this model while remaining in separate tables with workload-specific schemas.

![Metric, log, and trace tables are separate. Each is made of Tag, Timestamp, and Field columns, and all of them share one query engine.](/unified-observability-model.svg)

Every GreptimeDB table has a name and exactly one time index. Columns have the following roles:

- `Tag` columns participate in the primary key and group related rows. For metrics, they usually represent labels that identify a time series. Tags are optional: append-only log and event tables can have no primary-key columns.
- The `Timestamp` column is declared as the table's time index. It records event or sample time, helps GreptimeDB organize data by time, and enables efficient time-range queries.
- `Field` columns store measurements, log content, trace attributes, or other values. They can use numeric, string, JSON, timestamp, and other supported data types.

Rows are stored in the order of primary key and timestamp. When two rows have the same primary key and timestamp, a table keeps the latest one by default; [append-only tables](/reference/sql/create.md#create-an-append-only-table) keep every row. For the file layout, see [Storage Engine](/contributor-guide/datanode/storage-engine.md#data-layout-in-sst-files).

Most ingestion protocols [create tables automatically](/user-guide/ingest-data/overview.md#automatic-schema-generation) with this model. To choose primary-key columns and indexes yourself, see the [Schema Design Guide](/user-guide/deployments-administration/performance-tuning/design-table.md).

### Metrics

Prometheus Remote Write creates one table for each metric. For example, Prometheus scrapes these samples:

```text
http_requests_total{job="payment", instance="10.244.1.14:8080", namespace="shop", pod="payment-6c8d9f7b54-2vnfx", method="POST", code="200"} 2331
http_requests_total{job="payment", instance="10.244.1.14:8080", namespace="shop", pod="payment-6c8d9f7b54-2vnfx", method="POST", code="504"} 169
```

GreptimeDB creates the `http_requests_total` table when the samples arrive:

```sql
DESC TABLE http_requests_total;
```

```text
+--------------------+----------------------+------+------+---------+---------------+
| Column             | Type                 | Key  | Null | Default | Semantic Type |
+--------------------+----------------------+------+------+---------+---------------+
| code               | String               | PRI  | YES  |         | TAG           |
| greptime_timestamp | TimestampMillisecond | PRI  | NO   |         | TIMESTAMP     |
| greptime_value     | Float64              |      | YES  |         | FIELD         |
| instance           | String               | PRI  | YES  |         | TAG           |
| job                | String               | PRI  | YES  |         | TAG           |
| method             | String               | PRI  | YES  |         | TAG           |
| namespace          | String               | PRI  | YES  |         | TAG           |
| pod                | String               | PRI  | YES  |         | TAG           |
+--------------------+----------------------+------+------+---------+---------------+
```

- Each label is a Tag column. The combination of label values identifies a time series.
- `greptime_timestamp` is the Timestamp column and the time index.
- `greptime_value` is the Field column that holds the sample value.

Each sample is one row. The table is in the [sample data](/getting-started/sample-data.md), and you can query it with PromQL or SQL. See [Prometheus Data Model](/user-guide/ingest-data/for-observability/prometheus.md#data-model) for the mapping.

Other protocols, such as [InfluxDB Line Protocol](/user-guide/protocols/influxdb-line-protocol.md), can write several measurements in one row. Each measurement is then a separate Field column.

### Logs

An append-only table is often a better fit for access logs:

```sql
CREATE TABLE access_logs (
  access_time TIMESTAMP TIME INDEX,
  remote_addr STRING,
  http_status STRING,
  http_method STRING,
  http_refer STRING,
  user_agent STRING,
  request STRING
) WITH ('append_mode' = 'true');
```

- `access_time` is the Timestamp column.
- The table has no Tag columns or primary key.
- The remaining columns are Fields.
- [`append_mode`](/reference/sql/create.md#create-an-append-only-table) disables deduplication and deletion. It fits immutable log records, but not workloads that need row updates or deletes.
- Without a primary key, persisted rows are ordered by `access_time`.

See [Create a Table](/user-guide/deployments-administration/manage-data/basic-table-operations.md#create-a-table) and the [CREATE TABLE reference](/reference/sql/create.md) for column-role syntax and table options.

### Traces

GreptimeDB accepts OpenTelemetry traces through OTLP/HTTP and maps spans to tables with a time index, trace identifiers, span identifiers, attributes, and duration fields. See the [OTLP Trace Data Model](/user-guide/ingest-data/for-observability/opentelemetry.md#data-model-2).

Trace ingestion, storage, and SQL queries are first-class capabilities. GreptimeDB also provides a Jaeger-compatible query API.

## Design Considerations

The table model provides several practical properties:

- schemas expose types and column roles to the storage and query engines;
- SQL can filter, aggregate, and join data across tables;
- a row can contain multiple Field columns, avoiding the extra rows required by single-value models;
- tables can choose primary keys, merge behavior, append-only mode, indexes, TTL, and storage providers independently;
- automatic schema generation can create tables and columns for supported ingestion protocols;
- the same Tag, Timestamp, and Field concepts apply to metrics, logs, traces, and wide events without requiring them to share a table.

GreptimeDB manages table schemas with SQL. See [Table Management](/user-guide/deployments-administration/manage-data/basic-table-operations.md) and [Automatic Schema Generation](/user-guide/ingest-data/overview.md#automatic-schema-generation).

Tables can also carry an optional [table semantic layer](./semantic-layer.md) that describes signal identity and ingestion metadata to agents and other tools. Read [Observability 2.0 and wide events](./observability-2.md) for one optional way to retain more context in this model.
