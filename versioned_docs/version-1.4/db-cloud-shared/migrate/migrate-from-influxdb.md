This guide will help you understand the differences between the data models of GreptimeDB and InfluxDB, and guide you through the migration process.

## Data model differences

To understand the differences between the data models of InfluxDB and GreptimeDB, please refer to the [Data Model](/user-guide/ingest-data/for-iot/influxdb-line-protocol.md#data-model) in the Ingest Data documentation.

InfluxDB line protocol data is mapped to a GreptimeDB table as follows:

| InfluxDB | GreptimeDB |
| --- | --- |
| Measurement | Table |
| Tag | Primary key column |
| Field | Field column |
| Timestamp | `greptime_timestamp` time index column |

After writing representative data, verify each auto-created table before starting the full migration. Replace `measurement_name` with a measurement from your sample data:

```sql
DESC TABLE measurement_name;
SHOW CREATE TABLE measurement_name;
```

Confirm that the column types and primary key columns match your expectations, especially when measurements contain high-cardinality tags. If you need a different schema, [create the table manually](/user-guide/deployments-administration/manage-data/basic-table-operations.md#create-a-table) before importing data. Set `'merge_mode' = 'last_non_null'` on the table. The InfluxDB export writes one line per field, and this mode combines the fields of a point into one row.

## Database connection information

Before you begin writing or querying data, it's crucial to comprehend the differences in database connection information between InfluxDB and GreptimeDB.

- **Token**: The InfluxDB API token, used for authentication, aligns with the GreptimeDB authentication. When interacting with GreptimeDB using InfluxDB's client libraries or HTTP API, you can use `<greptimedb_user:greptimedb_password>` as the token.
- **Organization**: Unlike InfluxDB, GreptimeDB does not require an organization for connection.
- **Bucket**: An InfluxDB bucket is equivalent to a GreptimeDB database. Use `bucket` with the v2 write API and `db` with the v1 write API.
- **Database**: Ensure that the target database exists before writing data. Self-hosted GreptimeDB provides the `public` database by default; create other databases with [`CREATE DATABASE`](/user-guide/deployments-administration/manage-data/basic-table-operations.md#create-a-database).

<InjectContent id="get-database-connection-information" content={props.children}/>

## Ingest data

GreptimeDB is compatible with both v1 and v2 of InfluxDB's line protocol format,
facilitating a seamless migration from InfluxDB to GreptimeDB.

### HTTP API

To write a measurement to GreptimeDB, you can use the following HTTP API request:

<InjectContent id="write-data-http-api" content={props.children}/>

The `precision` parameter must match the timestamps in the request body. Accepted values are `ns`, `us`, `ms`, and `s`; the default is `ns`. For details, see the [InfluxDB line protocol documentation](/user-guide/ingest-data/for-iot/influxdb-line-protocol.md#protocols).

### Telegraf

GreptimeDB's support for the Influxdb line protocol ensures its compatibility with Telegraf.
To configure Telegraf, simply add GreptimeDB URL into Telegraf configurations:

<InjectContent id="write-data-telegraf" content={props.children}/>

### Client libraries

Writing data to GreptimeDB is a straightforward process when using InfluxDB client libraries.
Simply include the URL and authentication details in the client configuration.

For example:

<InjectContent id="write-data-client-libs" content={props.children}/>

In addition to the languages previously mentioned,
GreptimeDB also accommodates client libraries for other languages supported by InfluxDB.
You can code in your language of choice by referencing the connection information and code snippets provided earlier.

## Query data

GreptimeDB does not support Flux and InfluxQL. Migrate these queries to SQL or PromQL.

The following table summarizes common InfluxQL-to-SQL mappings:

| InfluxQL | GreptimeDB SQL |
| --- | --- |
| Measurement | Table |
| Tag or field | Column |
| `time` | Time index column, such as `greptime_timestamp` |
| `GROUP BY time()` | [Range Query](/reference/sql/range.md) or [`date_bin()`](/reference/sql/functions/df-functions.md#date_bin) |
| Latest point in each group | [`row_number()`](/reference/sql/functions/df-functions.md#row_number) window function |
| `difference()` or `elapsed()` | [`lag()`](/reference/sql/functions/df-functions.md#lag) or [`lead()`](/reference/sql/functions/df-functions.md#lead) window function |

For more query conversion examples, see the [InfluxDB to GreptimeDB migration guide](https://greptime.com/blogs/2026-06-02-influxdb-to-greptimedb-migration-guide).

PromQL (Prometheus Query Language) allows users to select and aggregate time series data in real time.
The result of an expression can be shown as a graph, viewed as tabular data in Prometheus's expression browser,
or consumed by external systems via the [HTTP API](/user-guide/query-data/promql.md#prometheus-http-api).

Suppose you are querying the maximum CPU usage from the `monitor` table, recorded over the past 24 hours.
In InfluxQL, the query might look something like this:

```sql [InfluxQL]
SELECT
   MAX("cpu")
FROM
   "monitor"
WHERE
   time > now() - 24h
GROUP BY
   time(1h), host
```

This InfluxQL query computes the maximum value of the `cpu` field from the `monitor` table,
considering only the data where the time is within the last 24 hours.
The results are then grouped into one-hour intervals for each host.

In Flux, the query might look something like this:

```flux [Flux]
from(bucket: "public")
  |> range(start: -24h)
  |> filter(fn: (r) => r._measurement == "monitor" and r._field == "cpu")
  |> group(columns: ["host"])
  |> aggregateWindow(every: 1h, fn: max, timeSrc: "_start")
```

A similar query in GreptimeDB SQL is:

```sql [SQL]
SELECT
    greptime_timestamp,
    host,
    MAX(cpu) RANGE '1h' AS max_cpu
FROM
    monitor
WHERE
    greptime_timestamp > NOW() - '24 hours'::INTERVAL
ALIGN '1h' BY (host)
ORDER BY greptime_timestamp DESC;
```

In this SQL query,
the `RANGE` clause determines the time window for the `MAX(cpu)` aggregation function,
while the `ALIGN` clause sets the step and aligns the windows to whole hours, as `GROUP BY time(1h)` does.
For more information on time window grouping, please refer to the [Aggregate data by time window](/user-guide/query-data/sql.md#aggregate-data-by-time-window) document.

A similar query in PromQL is:

```promql
max_over_time(monitor{__field__="cpu"}[1h])
```

The `[1h]` selector defines the lookback window. To produce one result per hour like the SQL query above, execute this PromQL as a range query, using the HTTP API's `start` and `end` parameters to define the time range and `step=1h` to define the evaluation interval.
For more information on PromQL, please refer to the [PromQL](https://prometheus.io/docs/prometheus/latest/querying/basics/) document.

## Visualize data

<InjectContent id="visualize-data" content={props.children}/>

## Migrate data

For a seamless migration of data from InfluxDB to GreptimeDB, you can follow these steps:

![Clients first write to both databases, then the historical data is imported into GreptimeDB, and finally clients write to GreptimeDB only.](/migration-dual-write.svg)

1. Write data to both GreptimeDB and InfluxDB so the two run in parallel during migration.
2. Export all historical data from InfluxDB and import the data into GreptimeDB.
3. Validate the schema, row counts, time ranges, and critical query results.
4. Gradually move read traffic to GreptimeDB.
5. Stop writing to InfluxDB after validation succeeds.

### Write data to both GreptimeDB and InfluxDB simultaneously

Writing to both GreptimeDB and InfluxDB keeps the two systems in parallel so you can compare them before cutting over.
It is not a transaction across both databases: a write can succeed on one side and fail on the other, so record failed
writes, retry each destination independently, and reconcile the two before switching over. Check that a row is actually missing before replaying it — an [append-only table](/user-guide/manage-data/overview.md#avoid-updating-data-by-creating-table-with-append_mode-option) keeps duplicate rows rather than merging them.
By utilizing InfluxDB's [client libraries](#client-libraries),
you can set up two client instances - one for GreptimeDB and another for InfluxDB.
Set the timestamp in the application and send the same point to both databases.
For guidance on writing data to GreptimeDB using the InfluxDB line protocol, please refer to the [Ingest Data](#ingest-data) section.

If retaining all historical data isn't necessary,
you can simultaneously write data to both GreptimeDB and InfluxDB for a specific period to accumulate the required recent data.
Subsequently, cease writing to InfluxDB and continue exclusively with GreptimeDB.
If a complete migration of all historical data is needed, please proceed with the following steps.

### Export data from InfluxDB v1 Server

Create a temporary directory to store the exported data of InfluxDB.

```shell
mkdir -p /path/to/export
```

Use the [`influx_inspect export` command](https://docs.influxdata.com/influxdb/v1/tools/influx_inspect/#export) of InfluxDB to export data.

```shell
influx_inspect export \
  -database <db-name> \
  -end <end-time> \
  -lponly \
  -datadir /var/lib/influxdb/data \
  -waldir /var/lib/influxdb/wal \
  -out /path/to/export/data
```

- The `-database` flag specifies the database to be exported.
- The `-end` flag specifies the end time of the data to be exported.
Must be in [RFC3339 format](https://datatracker.ietf.org/doc/html/rfc3339), such as `2024-01-01T00:00:00Z`.
Base it on the moment dual-write started. The bound is inclusive — the exporter keeps points whose timestamp equals it — so pass an instant just before that moment to avoid exporting a point that dual-write has already delivered.
- The `-lponly` flag specifies that only the Line Protocol data should be exported.
- The `-datadir` flag specifies the path to the data directory, as configured in the [InfluxDB data settings](https://docs.influxdata.com/influxdb/v1/administration/config/#data-settings).
- The `-waldir` flag specifies the path to the WAL directory, as configured in the [InfluxDB data settings](https://docs.influxdata.com/influxdb/v1/administration/config/#data-settings).
- The `-out` flag specifies the output directory.

The exported data in InfluxDB line protocol looks like the following:

```txt
disk,device=disk1s5s1,fstype=apfs,host=bogon,mode=ro,path=/ inodes_used=356810i 1714363350000000000
diskio,host=bogon,name=disk0 iops_in_progress=0i 1714363350000000000
disk,device=disk1s6,fstype=apfs,host=bogon,mode=rw,path=/System/Volumes/Update inodes_used_percent=0.0002391237988702021 1714363350000000000
...
```

### Export Data from InfluxDB v2 Server

Create a temporary directory to store the exported data of InfluxDB.

```shell
mkdir -p /path/to/export
```

Use the [`influx inspect export-lp` command](https://docs.influxdata.com/influxdb/v2/reference/cli/influxd/inspect/export-lp/) of InfluxDB to export data in the bucket to line protocol.

```shell
influxd inspect export-lp \
  --bucket-id <bucket-id> \
  --engine-path /var/lib/influxdb2/engine/ \
  --end <end-time> \
  --output-path /path/to/export/data
```

- The `--bucket-id` flag specifies the bucket ID to be exported.
- The `--engine-path` flag specifies the path to the engine directory, as configured in the [InfluxDB data settings](https://docs.influxdata.com/influxdb/v2.0/reference/config-options/#engine-path).
- The `--end` flag specifies the end time of the data to be exported. Must be in [RFC3339 format](https://datatracker.ietf.org/doc/html/rfc3339), such as `2024-01-01T00:00:00Z`.
Base it on the moment dual-write started. The bound is inclusive — the exporter keeps points whose timestamp equals it — so pass an instant just before that moment to avoid exporting a point that dual-write has already delivered.
- The `--output-path` flag specifies the output directory.

The outputs look like the following:

```json
{"level":"info","ts":1714377321.4795408,"caller":"export_lp/export_lp.go:219","msg":"exporting TSM files","tsm_dir":"/var/lib/influxdb2/engine/data/307013e61d514f3c","file_count":1}
{"level":"info","ts":1714377321.4940555,"caller":"export_lp/export_lp.go:315","msg":"exporting WAL files","wal_dir":"/var/lib/influxdb2/engine/wal/307013e61d514f3c","file_count":1}
{"level":"info","ts":1714377321.4941633,"caller":"export_lp/export_lp.go:204","msg":"export complete"}
```

The exported data in InfluxDB line protocol looks like the following:

```txt
cpu,cpu=cpu-total,host=bogon usage_idle=80.4448912910468 1714376180000000000
cpu,cpu=cpu-total,host=bogon usage_idle=78.50167052182304 1714376190000000000
cpu,cpu=cpu-total,host=bogon usage_iowait=0 1714375700000000000
cpu,cpu=cpu-total,host=bogon usage_iowait=0 1714375710000000000
...
```

### Import Data to GreptimeDB

For large data sets, export and import by measurement and time range, record completed batches so that interrupted migrations can resume, and split large files into smaller slices:

```shell
split -l 100000 -d -a 10 data data.
# -l [line_count]    Create split files line_count lines in length.
# -d                 Use a numeric suffix instead of a alphabetic suffix.
# -a [suffix_length] Use suffix_length letters to form the suffix of the file name.
```

You can import data using the HTTP API as described in the [write data section](#http-api).
The script provided below will help you in reading data from the files and importing it into GreptimeDB.

Suppose you are in the directory where the data files are stored:

```shell
.
├── data.0000000000
├── data.0000000001
├── data.0000000002
...
```

Replace the following placeholders with your GreptimeDB connection information to setup the environment variables:

```shell
export GREPTIME_USERNAME=<greptime_username>
export GREPTIME_PASSWORD=<greptime_password>
export GREPTIME_HOST=<host>
export GREPTIME_DB=<db-name>
```

Import the data from the files into GreptimeDB:

<InjectContent id="import-data-shell" content={props.children}/>

### Validate imported data

Before moving read traffic, compare each measurement in InfluxDB and GreptimeDB. At minimum, verify the row count, time range, non-null field count, and critical aggregations. For example:

```sql
SELECT
    COUNT(*) AS row_count,
    COUNT(cpu) AS cpu_value_count,
    MIN(greptime_timestamp) AS min_ts,
    MAX(greptime_timestamp) AS max_ts
FROM monitor;

SELECT host, COUNT(*) AS row_count
FROM monitor
GROUP BY host
ORDER BY row_count DESC;
```

Keep dual writes enabled while gradually moving read traffic. Stop writing to InfluxDB only after these checks and application-level queries produce the expected results.

If you need a more detailed migration plan or example scripts, please provide the specific table structure and data volume. The [GreptimeDB official community](https://github.com/orgs/GreptimeTeam/discussions) will offer further support. Welcome to join the [Greptime Slack](http://greptime.com/slack).
