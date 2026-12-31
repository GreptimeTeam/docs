---
keywords: [Grafana, data source, plugin, installation, connection settings, Prometheus, Jaeger, MySQL]
description: Steps to connect Grafana to GreptimeDB with the GreptimeDB plugin or the Prometheus, Jaeger, and MySQL data sources.
---

# Grafana

GreptimeDB can be configured as a [Grafana data source](https://grafana.com/docs/grafana/latest/datasources/add-a-data-source/).
Choose a data source by what you want to view:

- [GreptimeDB plugin](#greptimedb-data-source-plugin): metrics, logs, and traces with SQL.
- [Prometheus](#prometheus-data-source): metrics with PromQL.
- [Jaeger](#jaeger-data-source): trace search and the trace view.
- [MySQL](#mysql-data-source): SQL with a data source that is built into Grafana.

:::tip Use a read-only user
If authentication is enabled in GreptimeDB, connect Grafana with a read-only user.
Grafana runs every query as the user configured in the data source, and does not block
SQL statements that change or delete data. A GreptimeDB user without a
[permission mode](/user-guide/deployments-administration/authentication/static.md#permission-modes)
has read and write access. To create a read-only user, add `:ro` after the username in the
user configuration file:

```
grafana:ro=<password>
```
:::

## GreptimeDB data source plugin

The [GreptimeDB data source plugin](https://github.com/GreptimeTeam/greptimedb-grafana-datasource) is tailored for GreptimeDB: it provides better GreptimeDB SQL query support, plus Logs and Traces query types with OpenTelemetry presets and configurable column mappings. It is modified from the ClickHouse data source plugin.

### Installation

The plugin is not published in the Grafana plugin catalog, so install the unsigned archive and
allow it explicitly in `grafana.ini`:

```ini
[plugins]
allow_loading_unsigned_plugins = info8fcc-greptimedb-datasource
```

`GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS` is the equivalent environment variable. Grafana Cloud
does not accept unsigned plugins, so use a self-hosted Grafana. If you need a signed build bound to
your own Grafana `root_url`, [contact us](https://greptime.com/contactus).

Make sure Grafana is installed and running before installing the plugin.

You can choose one of the following installation methods:
- Download `info8fcc-greptimedb-datasource-unsigned.zip` from the [release
page](https://github.com/GreptimeTeam/greptimedb-grafana-datasource/releases/latest/) and unzip it
to your [grafana plugin
directory](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#plugins).
- Use grafana cli to download and install:
  ```shell
  grafana cli --pluginUrl https://github.com/GreptimeTeam/greptimedb-grafana-datasource/releases/latest/download/info8fcc-greptimedb-datasource-unsigned.zip plugins install info8fcc
  ```
- Use our [prebuilt Grafana docker
  image](https://hub.docker.com/r/greptime/grafana-greptimedb), which ships the
  plugin by default: `docker run -p 3000:3000
  greptime/grafana-greptimedb:latest`

Note that you may need to restart your grafana server after installing the plugin.

### Connection settings

Fill in the following URL in **Server address**:

```txt
http://<host>:4000
```

If Grafana runs in a container and GreptimeDB runs on the same machine, use `http://host.docker.internal:4000` with Docker Desktop. On Linux, start the Grafana container with `--network host` and use `http://localhost:4000`.

If authentication is enabled in GreptimeDB, select **Basic authentication** in the **Authentication** section and fill in the username and password:
- User: `<username>`
- Password: `<password>`

Then click the Save & Test button to test the connection.


### General Settings

Before selecting any query type, you first need to configure the **Database** and **Table** to query from.

| Setting   | Description                               |
| :-------- | :---------------------------------------- |
| **Database** | Select the database.     |
| **Table** | Set the table. |

Every Builder panel automatically includes a **Within Dashboard Time Range**
filter. This generates `$__timeFilter("col")` in the SQL, which the plugin
expands to the dashboard's current time range.

![DB Table Config](/grafana/dbtable.png)

---

### Table Query

Choose the `Table` query type when your query results **do not include a time column**. Suitable for displaying tabular data.

| Setting   | Description                                     |
| :-------- | :---------------------------------------------- |
| **Columns** | Select the columns you want to retrieve. Multiple selections are allowed. |
| **Filters** | Set conditions to filter your data.             |

![Table Query](/grafana/table.png)

---

### Time Series Query

Select the `Time Series` query type when your query includes a time column and
numerical values. Ideal for visualizing metrics over time.

#### Time bucketing with `date_bin`

For aggregating metrics over a time range, use `date_bin` to downsample time
series data: it calculates time intervals and returns the start of the interval
nearest to each timestamp, so rows are grouped into time-based bins (windows).
Apply an aggregate or selector function to each window.

This raw SQL query sums input tokens per time bucket from a `greptime_trace_v2` table.

```sql
SELECT date_bin('$__interval', timestamp) AS time,
       SUM(span_attributes."gen_ai.usage.input_tokens"::BIGINT) AS input_tokens
FROM opentelemetry_traces
WHERE $__timeFilter(timestamp)
GROUP BY time
ORDER BY time;
```

`$__interval` follows the Grafana panel interval; `$__timeFilter` limits the
dashboard time range. See [SQL Macros](#sql-macros) for more macros.

| Setting | Description |
|:--------|:------------|
| **Time** | Select the time column. |
| **Columns** | Select label columns (e.g. `host`, `region`). |
| **Aggregates** | AVG / MAX / MIN / SUM / COUNT on value columns. |
| **Group By** | Select columns to group by. |
| **Filters** | Optional conditions: `=`, `!=`, `>`, `<`, `LIKE`, `IN`, `IS NULL`, AND/OR. |

![Time Series](/grafana/series.png)

#### Multi-Frame Splitting

When the query result contains **time + string + number** fields, the plugin
automatically splits the long table into multiple frames — one per unique label
combination. Grafana renders each frame as a separate series in the chart.

For example, `GROUP BY host` with three hosts produces three frames (host-a,
host-b, host-c), each with its own label and color.

To avoid splitting, use the `Table` query type instead.

---

### Logs Query

Choose the `Logs` query type for log data.

| Setting | Description |
|:--------|:------------|
| **Time** | Select the timestamp column. |
| **Message** | Select the column containing the log content. |
| **Log Level** | (Optional) Select the column for log severity. |
| **Context Columns** | Extra columns shown when you expand a log line (from data source config). |

![Logs](/grafana/logs.png)

**Full-text search**: use `matches_term(body, 'keyword')` for exact
term/phrase matching.

#### Logs Context Query

Performs an approximate time range query based on the value of context columns in a log row.

* First, set the context column in Connection Page.
![Context Config](/grafana/context2.png)
* Then, when making a query, include the context column in the query.
![Query Config](/grafana/context1.png)

---

### Traces Query

Select the `Traces` query type to view traces with the GreptimeDB plugin.
For `greptime_trace_v2` tables, use Grafana's
[Jaeger data source](/user-guide/query-data/jaeger.md#configure-the-grafana-jaeger-plugin) to view spans and their attributes.

| Main Setting          | Description                                                                                             |
| :-------------------- | :------------------------------------------------------------------------------------------------------ |
| **Trace Mode** | Select `Trace Search` to query a list of traces.                                                        |
| **Trace Id Column** | Default value: `trace_id`                                                                               |
| **Span Id Column** | Default value: `span_id`                                                                                |
| **Parent Span ID Column** | Default value: `parent_span_id`                                                                       |
| **Service Name Column** | Default value: `service_name`                                                                         |
| **Operation Name Column** | Default value: `span_name`                                                                            |
| **Start Time Column** | Default value: `timestamp`                                                                              |
| **Duration Time Column** | Default value: `duration_nano`                                                                          |
| **Duration Unit** | Default value: `nanoseconds`                                                                           |
| **Tags Column** | For `greptime_trace_v1`, select one or more flattened span attribute columns, such as `span_attributes.http.request.method`. |
| **Service Tags Column** | For `greptime_trace_v1`, select one or more flattened resource attribute columns, such as `resource_attributes.host.name`. |

![Traces](/grafana/traceconfig.png)

#### Attribute Auto-Discovery

For `greptime_trace_v1` tables, when the Trace ID query uses `SELECT *`, the plugin
shows columns with the `span_attributes.` and `resource_attributes.` prefixes as
expandable tags in the waterfall.

### SQL Macros

Use these macros in raw SQL mode. The plugin expands them to
GreptimeDB-compatible SQL.

#### Time Range

| Macro | Expands To |
|-------|-----------|
| `$__timeFilter(col)` | `"col" >= 'ISO' AND "col" <= 'ISO'` |
| `$__timeFilter_ms(col)` | Same (ms precision) |
| `$__fromTime` | Start time as ISO string |
| `$__toTime` | End time as ISO string |
| `$__fromTime_ms` | Start time as ms ISO string |
| `$__toTime_ms` | End time as ms ISO string |

#### Time Interval

| Macro | Expands To |
|-------|-----------|
| `$__timeInterval(col)` | `date_bin('<interval>', col)` |
| `$__timeInterval_ms(col)` | `date_bin('<interval>', "col")` (ms) |
| `$__interval` | Panel interval literal (e.g. `15s`) |
| `$__interval_s` | Panel interval in seconds (e.g. `15`) |

#### Date Filters

| Macro | Expands To |
|-------|-----------|
| `$__dateFilter(col)` | `"col" >= 'YYYY-MM-DD' AND "col" <= 'YYYY-MM-DD'` |
| `$__dateTimeFilter(dc, tc)` | Date + time combined filter |
| `$__dt(dc, tc)` | Alias for `$__dateTimeFilter` |

#### Special

| Macro | Expands To |
|-------|-----------|
| `$__conditionalAll(condition, $var)` | `1=1` when `$var` is All or empty; otherwise `condition` as written, e.g. `$__conditionalAll(host IN (${host:singlequote}), $host)` |

#### Identifier Quoting

The plugin automatically adds double quotes around column names in macros.
`$__timeFilter(timestamp)` and `$__timeFilter("timestamp")` both expand to
`"timestamp" >= 'ISO1' AND "timestamp" <= 'ISO2'`. The `date_bin` function
does NOT quote its column argument: `date_bin('15s', ts)`.

### Native Grafana alerting

The plugin evaluates queries on the backend, so the same panel SQL—including
time macros such as `$__timeFilter`—can be used directly in a Grafana alert
rule.

### Configuring Column Mappings

Before using the Logs or Traces query types, configure the default column names
in the data source settings so the Query Builder can automatically map them.
The examples below follow OpenTelemetry conventions; if your schema differs, map
the fields to your own column names.

#### Logs Config

| Field | Purpose | Example (OTel) |
|-------|---------|----------------|
| Default log table | Default log table | `opentelemetry_logs` |
| Time Column | Timestamp column | `timestamp` |
| Log Message Column | Log body column | `body` |
| Log Level Column | Log severity/level column | `severity_text` |
| Trace ID Column | Trace ID for linking | `trace_id` |
| Context Columns | Extra columns shown on log line expand | `scope_name`, `trace_id` |

Enable **Auto-Select Columns** to automatically include them in log queries.

#### Traces Config

| Field | Purpose | Example (OTel) |
|-------|---------|----------------|
| Default trace table | Default trace table | `opentelemetry_traces` |
| Trace ID Column | Trace ID | `trace_id` |
| Span ID Column | Span ID | `span_id` |
| Parent Span ID Column | Parent Span ID | `parent_span_id` |
| Service Name Column | Service name | `service_name` |
| Operation Name Column | Span/operation name | `span_name` |
| Duration Time Column | Duration value | `duration_nano` |
| Duration Unit | Unit of duration column | `nanoseconds` |
| Start Time Column | Span start time | `timestamp` |
| Tags Column | Prefix for flattened span attributes in `greptime_trace_v1` | `span_attributes` |
| Service Tags Column | Prefix for flattened resource attributes in `greptime_trace_v1` | `resource_attributes` |

#### OTel Preset

If your table follows OpenTelemetry conventions, enable **Use OTel** and select
a version. All column fields above are filled automatically. You can toggle OTel
on/off in both the data source config and the Query Builder panel editor.

When OTel is enabled, the OTel preset uses GreptimeDB-style lowercase underscore
column names (e.g. `trace_id` not `TraceId`), since GreptimeDB does not preserve
case.

Full OTel 1.29.0 column map:

| Hint | Column |
|------|--------|
| Time | `timestamp` |
| LogLevel | `severity_text` |
| LogMessage | `body` |
| TraceId | `trace_id` |
| TraceSpanId | `span_id` |
| TraceParentSpanId | `parent_span_id` |
| TraceServiceName | `service_name` |
| TraceOperationName | `span_name` |
| TraceDurationTime | `duration_nano` |
| TraceTags | `span_attributes` |
| TraceServiceTags | `resource_attributes` |
| TraceStatusCode | `span_status_code` |
| TraceEventsPrefix | `span_events` |

### Included Dashboards

The plugin ships with two dashboards. After you configure a GreptimeDB data source:

1. Open **Connections → Data sources →** your GreptimeDB instance
2. Open the **Dashboards** tab
3. Click **Import** next to a dashboard

Included dashboards:

- **GreptimeDB - OTel Min Demo**
- **GenAI Observability**

![GenAI Observability](/grafana/genai-observability.jpg)

Sample data for these dashboards can be written into GreptimeDB via the [genai-observability](https://github.com/GreptimeTeam/demo-scene/tree/main/genai-observability) demo in [demo-scene](https://github.com/GreptimeTeam/demo-scene).

## Prometheus data source

Click the "Add data source" button and select Prometheus as the type.

Fill in **Prometheus server URL** in the **Connection** section:

```txt
http://<host>:4000/v1/prometheus
```

If authentication is enabled in GreptimeDB, select **Basic authentication** in the **Authentication** section and fill in the username and password:

- User: `<username>`
- Password: `<password>`

In the **HTTP headers** section, add one header:

- Header: `x-greptime-db-name`
- Value: `<dbname>`

Then click "Save & Test" button to test the connection.

For how to query data with PromQL, please refer to the [Prometheus Query Language](/user-guide/query-data/promql.md) document.

## Jaeger data source

Use the Jaeger data source to search for traces and view them in Grafana.

Click the "Add data source" button and select Jaeger as the type.

Fill in **URL** in the **Connection** section:

```txt
http://<host>:4000/v1/jaeger
```

If authentication is enabled in GreptimeDB, select **Basic authentication** in the **Authentication** section and fill in the username and password:

- User: `<username>`
- Password: `<password>`

In the **HTTP headers** section, add the headers you need:

| Header | Value |
| --- | --- |
| `x-greptime-db-name` | The database that stores the traces. The default is `public`. |
| `x-greptime-trace-table-name` | The trace table. The default is `opentelemetry_traces`. |

Click "Save & Test", and then open **Explore**, select the data source, and set **Query type** to **Search**. The settings are correct if the **Service Name** list shows your services. "Save & Test" checks only that the endpoint is reachable, so an empty list means that you need to check the credentials, database, and table name.

For how to write trace data and query it, please refer to the [Jaeger](/user-guide/query-data/jaeger.md) document.

## MySQL data source

Click the "Add data source" button and select MySQL as the type. Fill in the following settings. **Session Timezone** is under **Additional settings**:

- Host URL: `<host>:4002`
- Database: `<dbname>`
- Username: `<username>`
- Password: `<password>`
- Session Timezone: `UTC`

Then click "Save & Test" button to test the connection.

Note that you need to use raw SQL editor for panel creation. SQL Builder is not
supported due to timestamp data type difference between GreptimeDB and vanilla
MySQL.

For how to query data with SQL, please refer to the [Query Data with SQL](/user-guide/query-data/sql.md) document.
