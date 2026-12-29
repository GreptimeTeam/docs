---
keywords: [copy statement, SQL, export data, import data, file format, cloud storage]
description: Describes the `COPY` statement used to export and import table or database data to and from files, including options for file format, time range, and cloud storage connections.
---

# COPY

Exporting to a server-side file requires both write permission and read permission (`copy.to`) on the source. PostgreSQL `COPY (query) TO STDOUT` streams results to the client and checks the permissions of the inner query. `COPY DATABASE` checks the source tables for export and the destination tables for import. Permission failures stop the operation even with `continue_on_error` enabled.

Remote connections follow the [SQL remote storage policy](/user-guide/deployments-administration/configuration.md#sql-access-to-remote-storage). When supplying credentials explicitly, use both `ACCESS_KEY_ID` and `SECRET_ACCESS_KEY` for S3, including when using `SESSION_TOKEN`. For signed OSS requests, supply both `ACCESS_KEY_ID` and `ACCESS_KEY_SECRET`, or omit both to use server credentials when the policy permits it. An Azure `ACCOUNT_KEY` requires an `ACCOUNT_NAME` or an endpoint from which the account name can be derived.

## COPY TABLE
### COPY TO

`COPY TO` is used to export the contents of a table to a file.

The syntax for using `COPY TO` is as follows:

```sql
COPY tbl TO 'output.parquet' WITH (FORMAT = 'parquet');
```

The command starts with the keyword `COPY`, followed by the name of the table you want to export data from (`tbl` in this case).

`TO` specifies the file path and name to save the exported
data (`output.parquet` in this case).

:::tip NOTE
The output file is created on the GreptimeDB server node that executes the query, not on the client machine that issues the SQL. Make sure the path is accessible and writable on that server, or export to S3, GCS, Azure Blob Storage, or other supported cloud storage services via `CONNECTION`.

Standalone deployments read and write local files under `storage.copy_root` (default `<data_home>/copy`). Relative paths resolve against this directory, and absolute paths must be inside it. Distributed deployments read and write object storage such as S3, OSS, GCS, or Azure Blob Storage. See [Migrate Local SQL File Access](/user-guide/deployments-administration/migrate-local-sql-file-access.md) for details.
:::

For example, to export data to CSV or JSON with custom timestamp and date formats:

```sql
COPY tbl TO 'tbl.csv' WITH (
  FORMAT = 'csv',
  TIMESTAMP_FORMAT = '%Y/%m/%d %H:%M:%S',
  DATE_FORMAT = '%Y-%m-%d'
);
```

```sql
COPY (SELECT * FROM tbl) TO 'tbl.json' WITH (
  FORMAT = 'json',
  TIMESTAMP_FORMAT = '%Y/%m/%d %H:%M:%S',
  DATE_FORMAT = '%Y-%m-%d'
);
```

You can also export data to a compressed CSV or JSON file:

```sql
COPY tbl TO 'tbl.csv.gz' WITH (
  FORMAT = 'csv',
  COMPRESSION_TYPE = 'gzip'
);
```

:::tip NOTE
When using compression, ensure the file extension matches the compression type: `.gz` for gzip, `.zst` for zstd, `.bz2` for bzip2, and `.xz` for xz.
:::

#### `WITH` Option

`WITH` adds options such as the file `FORMAT` which specifies the format of the exported file. In this example, the format is Parquet; it is a columnar storage format used for big data processing. Parquet efficiently compresses and encodes columnar data for big data analytics.

| Option  | Description  | Required |
|---|---|---|
| `FORMAT` | Target file(s) format: `parquet` (default), `csv`, or `json` | Optional |
| `START_TIME`/`END_TIME`| The time range within which data should be exported. `START_TIME` is inclusive and `END_TIME` is exclusive. | Optional |
| `COMPRESSION_TYPE` | Compression algorithm for the exported file. Supported values: `gzip`, `zstd`, `bzip2`, `xz`. Only supported for CSV and JSON formats. | Optional |
| `TIMESTAMP_FORMAT` | Custom format for timestamp columns when exporting to CSV format. Uses [strftime](https://docs.rs/chrono/latest/chrono/format/strftime/index.html) format specifiers (e.g., `'%Y-%m-%d %H:%M:%S'`). To set it for JSON output, [export query results](#copy-query-results). | Optional |
| `DATE_FORMAT` | Custom format for date columns when exporting to CSV format. Uses [strftime](https://docs.rs/chrono/latest/chrono/format/strftime/index.html) format specifiers (e.g., `'%Y-%m-%d'`). To set it for JSON output, [export query results](#copy-query-results). | Optional |
| `TIME_FORMAT` | Custom format for time columns when exporting to CSV format. Uses [strftime](https://docs.rs/chrono/latest/chrono/format/strftime/index.html) format specifiers (e.g., `'%H:%M:%S'`). To set it for JSON output, [export query results](#copy-query-results). | Optional |

#### `CONNECTION` Option

`COPY TO` supports exporting data to cloud storage services. See [connect-to-s3](#connect-to-s3), [connect-to-gcs](#connect-to-gcs), [connect-to-azure-blob-storage](#connect-to-azure-blob-storage), or [connect-to-alibaba-cloud-oss](#connect-to-alibaba-cloud-oss) for more details.

### COPY FROM

For source columns inferred as numeric, JSON imports and CSV imports with `SKIP_BAD_RECORDS=false` parse `DECIMAL` values at full precision, round to the target scale, and report overflow. Numeric JSON columns also support the full range of `BIGINT UNSIGNED`.

With `SKIP_BAD_RECORDS=true`, CSV imports can truncate extra fractional digits and skip rows with parsing errors. Quoted JSON numbers can be inferred as strings. Casting an out-of-range string to a nullable `DECIMAL` can produce `NULL`.

`COPY FROM` is used to import data from a file into a table.

The syntax for using `COPY FROM` is as follows:

```sql no-run
COPY [<db>.]<table_name>
FROM { '<path>/[<filename>]' }
[ [ WITH ]
 (
   [ FORMAT =  { 'CSV' | 'JSON' | 'PARQUET' | 'ORC' } ]
   [ PATTERN = '<regex_pattern>' ]
 )
]
[LIMIT NUM]
```

The command starts with the keyword `COPY`, followed by the name of the table you want to import data into.

#### `WITH` Option

`FORMAT` specifies the file format of the imported file. In this example, the format is Parquet.

`PATTERN` is a regular expression that selects files by name. The following statement imports every file in `backup/` whose name contains `parquet`:

```sql
COPY tbl FROM 'backup/' WITH (FORMAT = 'parquet', PATTERN = '.*parquet.*');
```

Specifically, if you only have one file to import, you can use the following syntax:

```sql
COPY tbl FROM 'backup/tbl.parquet' WITH (FORMAT = 'parquet');
```

You can also import data from a compressed CSV or JSON file:

```sql
COPY tbl FROM 'tbl.csv.gz' WITH (
  FORMAT = 'csv',
  COMPRESSION_TYPE = 'gzip'
);
```

When importing CSV data, you can set `SKIP_BAD_RECORDS = 'true'` to skip rows with parsing or casting errors and continue importing:

```sql
COPY tbl FROM 'tbl.csv' WITH (
  FORMAT = 'csv',
  SKIP_BAD_RECORDS = 'true'
);
```

| Option  | Description  | Required |
|---|---|---|
| `FORMAT` | Source file(s) format: `parquet` (default), `csv`, `json`, or `orc` | Optional |
| `PATTERN` | Regular expression that selects files by name, e.g., `.*_today\.parquet` | Optional |
| `COMPRESSION_TYPE` | Compression algorithm for the imported file. Supported values: `gzip`, `zstd`, `bzip2`, `xz`. Only supported for CSV and JSON formats. | Optional |
| `DELIMITER` | Field delimiter of the CSV file, as the decimal ASCII code of the character. For example, `'59'` for `;` and `'9'` for a tab. Default is `'44'` (`,`). Only supported for CSV format. | Optional |
| `SCHEMA_INFER_MAX_RECORD` | Maximum number of records read to infer the file schema. Default is `1000`. Only supported for CSV and JSON formats. | Optional |
| `HEADERS` | Whether the CSV file has a header row. Supported values: `true`, `false`. Default is `true`. | Optional |
| `SKIP_BAD_RECORDS` | Whether to skip rows with parsing or casting errors during CSV import. Supported values: `true`, `false`. Default is `false`. Only supported for CSV format. | Optional |
| `STRICT_HEADERS` | Whether to validate CSV headers against the table schema before importing. Supported values: `true`, `false`. Default is `false`. Only supported for CSV format, and requires `HEADERS = 'true'`. | Optional |

:::tip NOTE
By default, CSV files are parsed with headers and columns are matched by name.

To import headerless CSV files, set `HEADERS = 'false'`. In this mode, columns are mapped by position following the target table schema order. You can use `SHOW CREATE TABLE <table_name>` to inspect the table column order.
:::

#### STRICT_HEADERS Option

By default, header matching is lenient: CSV columns the table does not have are ignored, and table columns the CSV does not have fall back to the normal insert and default-value handling.

Set `STRICT_HEADERS = 'true'` to validate the header row before any data is read. The import fails if the CSV has:

- a column the table does not have,
- no column for a column the table does have,
- the same header name more than once.

```sql
COPY monitor FROM 'monitor.csv' WITH (FORMAT = 'CSV', STRICT_HEADERS = 'true');
```

A mismatch reports all three categories at once:

```
ERROR:  CSV header mismatch in path: monitor.csv, unknown columns: ["extra"], missing columns: [], duplicate columns: []
```

:::warning
The missing-column check covers **every** column in the table, including nullable columns and columns with a default value. A CSV that omits any of them is rejected.

`STRICT_HEADERS = 'true'` cannot be combined with `HEADERS = 'false'` — a headerless CSV has no header names to validate. The combination returns `strict_headers=true requires headers=true`.
:::

#### `CONNECTION` Option

`COPY FROM` also supports importing data from cloud storage services. See [connect-to-s3](#connect-to-s3), [connect-to-gcs](#connect-to-gcs), [connect-to-azure-blob-storage](#connect-to-azure-blob-storage), or [connect-to-alibaba-cloud-oss](#connect-to-alibaba-cloud-oss) for more details.

#### LIMIT

`LIMIT` sets the maximum number of rows to import. The following statement imports at most 1,000 rows:

```sql
COPY tbl FROM 'tbl.csv' WITH (FORMAT = 'csv') LIMIT 1000;
```

### Connect to S3

You can copy data from/to S3

```sql
-- COPY FROM
COPY tbl FROM '<URL>' WITH (FORMAT = 'parquet') CONNECTION(REGION = 'us-west-2');

-- COPY TO
COPY tbl TO '<URL>' WITH (FORMAT = 'parquet') CONNECTION(REGION = 'us-west-2');
```

#### URL

Notes: You should specify a file using `S3://bucket/key-name`. The following example shows the correct format.

```
s3://my-bucket/data.parquet
```

To address the bucket in virtual-hosted style, keep the same URL and set `ENABLE_VIRTUAL_HOST_STYLE` to `true` in `CONNECTION`:

```sql
COPY tbl FROM 's3://my-bucket/data.parquet' WITH (FORMAT = 'parquet')
  CONNECTION(REGION = 'us-west-2', ENABLE_VIRTUAL_HOST_STYLE = 'true');
```

:::tip NOTE
Select **Copy S3 URI** in the S3 console to get a URL in this format.
:::

#### Options

You can set the following **CONNECTION** options:

| Option  | Description  | Required |
|---|---|---|
| `REGION` | AWS region name.  e.g., `us-west-2`  | **Required** |
| `ENDPOINT`  | The bucket endpoint. e.g., `s3.us-west-2.amazonaws.com`  | Optional |
| `ACCESS_KEY_ID` | ACCESS_KEY_ID Your access key ID for connecting the AWS S3 compatible object storage.  | Optional |
| `SECRET_ACCESS_KEY` | Your secret access key for connecting the AWS S3 compatible object storage.  | Optional |
| `ENABLE_VIRTUAL_HOST_STYLE` | If you use virtual hosting to address the bucket, set it to "true".| Optional |
| `SESSION_TOKEN` | Your temporary credential for connecting the AWS S3 service. | Optional |

### Connect to GCS

You can copy data from/to Google Cloud Storage (GCS).

```sql
-- COPY FROM
COPY tbl FROM 'gcs://<bucket>/<path>' WITH (FORMAT = 'parquet') CONNECTION(SCOPE = 'https://www.googleapis.com/auth/devstorage.read_write');

-- COPY TO
COPY tbl TO 'gcs://<bucket>/<path>' WITH (FORMAT = 'parquet') CONNECTION(SCOPE = 'https://www.googleapis.com/auth/devstorage.read_write');
```

#### URL

Specify the file or directory using `gcs://bucket/path`. For example:

```
gcs://my-bucket/data.parquet
```

#### Options

| Option  | Description  | Required |
|---|---|---|
| `SCOPE` | The scope for GCS access, e.g., `https://www.googleapis.com/auth/devstorage.read_write` | Optional |
| `CREDENTIAL` | Base64-encoded service account JSON key. The key must have `type` set to `service_account` and contain nonempty `private_key` and `client_email` fields. | Optional |
| `ENDPOINT` | The endpoint of the GCS service. | Optional |

### Connect to Azure Blob Storage

You can copy data from/to Azure Blob Storage.

```sql
-- COPY FROM
COPY tbl FROM 'azblob://<container>/<path>' WITH (FORMAT = 'parquet') CONNECTION(ACCOUNT_NAME = 'my-account', ACCOUNT_KEY = 'my-key');

-- COPY TO
COPY tbl TO 'azblob://<container>/<path>' WITH (FORMAT = 'parquet') CONNECTION(ACCOUNT_NAME = 'my-account', ACCOUNT_KEY = 'my-key');
```

#### URL

Specify the file or directory using `azblob://container/path`. For example:

```
azblob://my-container/data.parquet
```

#### Options

| Option  | Description  | Required |
|---|---|---|
| `ACCOUNT_NAME` | Azure storage account name. | Optional |
| `ACCOUNT_KEY` | Azure storage account key. | Optional |
| `ENDPOINT` | The endpoint of the Azure Blob Storage service. | Optional |
| `SAS_TOKEN` | Shared access signature (SAS) token for Azure Blob Storage. | Optional |

### Connect to Alibaba Cloud OSS

You can copy data from/to Alibaba Cloud Object Storage Service (OSS).

```sql
-- COPY FROM
COPY tbl FROM 'oss://<bucket>/<path>' WITH (FORMAT = 'parquet') CONNECTION(ENDPOINT = 'https://oss-cn-hangzhou.aliyuncs.com', ACCESS_KEY_ID = 'my-key-id', ACCESS_KEY_SECRET = 'my-key-secret');

-- COPY TO
COPY tbl TO 'oss://<bucket>/<path>' WITH (FORMAT = 'parquet') CONNECTION(ENDPOINT = 'https://oss-cn-hangzhou.aliyuncs.com', ACCESS_KEY_ID = 'my-key-id', ACCESS_KEY_SECRET = 'my-key-secret');
```

#### URL

Specify the file or directory using `oss://bucket/path`. For example:

```
oss://my-bucket/data.parquet
```

#### Options

| Option  | Description  | Required |
|---|---|---|
| `ENDPOINT` | The endpoint of the OSS region, e.g., `https://oss-cn-hangzhou.aliyuncs.com` | **Required** |
| `ACCESS_KEY_ID` | Your AccessKey ID. Set it together with `ACCESS_KEY_SECRET`. | Optional |
| `ACCESS_KEY_SECRET` | Your AccessKey secret. | Optional |
| `SKIP_SIGNATURE` | Set it to `'true'` to access a public bucket without credentials. `ALLOW_ANONYMOUS` is an alias. | Optional |

## COPY Query Results

You can use the `COPY` statement to export the results of a query to a file. The syntax is as follows:

```sql no-run
COPY (<QUERY>) TO '<PATH>' [ WITH (FORMAT = { 'CSV' | 'JSON' | 'PARQUET' }) ];
```

| Option  | Description  | Required |
|---|---|---|
| `QUERY` | The SQL SELECT statement to execute | **Required** |
| `PATH` | The file path where the output will be written | **Required** |
| `FORMAT` | The output file format: `parquet` (default), `csv`, or `json` | Optional |
| `COMPRESSION_TYPE` | Compression algorithm for the exported file. Supported values: `gzip`, `zstd`, `bzip2`, `xz`. Only supported for CSV and JSON formats. | Optional |
| `TIMESTAMP_FORMAT` | Custom format for timestamp columns when exporting to CSV or JSON format. Uses [strftime](https://docs.rs/chrono/latest/chrono/format/strftime/index.html) format specifiers. Supported for CSV and JSON formats. | Optional |
| `DATE_FORMAT` | Custom format for date columns when exporting to CSV or JSON format. Uses [strftime](https://docs.rs/chrono/latest/chrono/format/strftime/index.html) format specifiers. Supported for CSV and JSON formats. | Optional |
| `TIME_FORMAT` | Custom format for time columns when exporting to CSV or JSON format. Uses [strftime](https://docs.rs/chrono/latest/chrono/format/strftime/index.html) format specifiers. Supported for CSV and JSON formats. | Optional |

### PostgreSQL `COPY ... TO STDOUT`

When you connect through the PostgreSQL protocol, you can stream query results to the client with `COPY (<QUERY>) TO STDOUT`. This is useful when you want the output to be handled by the PostgreSQL client, such as `psql`, instead of writing a file on the GreptimeDB server. PostgreSQL-compatible option syntax is supported in both forms: `WITH (...)` and bare `(...)`.

```sql
COPY (SELECT * FROM tbl WHERE host = 'host1') TO STDOUT;
COPY (SELECT * FROM tbl WHERE host = 'host1') TO STDOUT WITH (FORMAT csv);
COPY (SELECT * FROM tbl WHERE host = 'host1') TO STDOUT (FORMAT binary);
COPY (SELECT * FROM tbl WHERE host = 'host1') TO STDOUT WITH (FORMAT csv, HEADER, DELIMITER ';');
```

- `FORMAT` supports PostgreSQL text output (default when omitted), `csv`, `binary`, and `arrow`.
- `HEADER` writes the column names as the first line. `DELIMITER` sets the column separator, a tab for text and a comma for CSV by default. Both apply only to text and CSV output.
- Any other option returns an error.
- `COPY ... TO STDOUT` is only supported for query results, that is, `COPY (<QUERY>)`, on the PostgreSQL protocol.

For example, in `psql` you can use `\copy` to save the streamed result to a local file on the client machine:

```sql no-run
\copy (SELECT * FROM tbl WHERE host = 'host1') TO '/tmp/file.csv' WITH (FORMAT csv)
```

With `FORMAT arrow`, the output is an Arrow IPC stream that `pyarrow.ipc.open_stream` can read. The number in the `COPY` command tag counts messages, not rows. Redirect the output of `psql` to a file:

```bash
psql -X -h 127.0.0.1 -p 4003 -d public \
  -c "COPY (SELECT * FROM tbl WHERE host = 'host1') TO STDOUT WITH (FORMAT arrow)" > export.arrow
```

For example, the following statement exports query results to a CSV file:

```sql
COPY (SELECT * FROM tbl WHERE host = 'host1') TO 'host1.csv' WITH (FORMAT = 'csv');
```

You can also export query results to a compressed file:

```sql
COPY (SELECT * FROM tbl WHERE host = 'host1') TO 'host1.json.gz' WITH (
  FORMAT = 'json',
  COMPRESSION_TYPE = 'gzip'
);
```

You can also specify custom date and time formats when exporting to CSV or JSON:

```sql
COPY (SELECT * FROM tbl WHERE host = 'host1') TO 'host1.csv' WITH (
  FORMAT = 'csv',
  TIMESTAMP_FORMAT = '%m-%d-%Y %H:%M:%S',
  DATE_FORMAT = '%Y/%m/%d'
);
```

```sql
COPY (SELECT * FROM tbl WHERE host = 'host1') TO 'host1.json' WITH (
  FORMAT = 'json',
  TIMESTAMP_FORMAT = '%m-%d-%Y %H:%M:%S',
  DATE_FORMAT = '%Y/%m/%d'
);
```

## COPY DATABASE

Beside copying specific table to/from some path, `COPY` statement can also be used to copy whole database to/from some path. The syntax for copying databases is:

```sql no-run
COPY DATABASE <db_name>
  [TO | FROM] '<PATH>'
  WITH (
    FORMAT = { 'CSV' | 'JSON' | 'PARQUET' },
    START_TIME = '<START TIMESTAMP>',
    END_TIME = '<END TIMESTAMP>',
    PARALLELISM = <number>
    [, CONTINUE_ON_ERROR = 'true' ]
    [, EXPERIMENTAL_METRIC_EXPORT = 'true' ]
  )
  [CONNECTION(
    REGION = '<REGION NAME>',
    ENDPOINT = '<ENDPOINT>',
    ACCESS_KEY_ID = '<ACCESS KEY>',
    SECRET_ACCESS_KEY = '<SECRET KEY>',
    ENABLE_VIRTUAL_HOST_STYLE = '[true | false]',
  )]
```

| Option  | Description  | Required |
|---|---|---|
| `FORMAT` | File format: `parquet` (default), `csv`, or `json` | Optional |
| `START_TIME`/`END_TIME`| The time range within which data should be exported. `START_TIME` is inclusive and `END_TIME` is exclusive. | Optional |
| `PARALLELISM` | Number of tables to process in parallel. For example, if a database contains 30 tables and `PARALLELISM` is set to 8, then 8 tables will be processed concurrently. Defaults to the total number of CPU cores, with a minimum value of 1. | Optional |
| `CONTINUE_ON_ERROR` | For `COPY DATABASE ... FROM`. Set to `'true'` to skip files that fail to import and continue with the rest. The server log records each failure. Defaults to `'false'`. | Optional |
| `EXPERIMENTAL_METRIC_EXPORT` | Set to `'true'` to use the experimental export path for Metric Engine tables in this `COPY DATABASE ... TO` statement. Defaults to `'false'`. | Optional |

> - When copying databases, `<PATH>` must end with `/`.
> - `CONNECTION` parameters can also be used to copying databases to/from object storage services like AWS S3, GCS, and Azure Blob Storage.

### Examples

```sql
-- Export all tables' data to export/
COPY DATABASE public TO 'export/' WITH (FORMAT='parquet');

-- Export all table data using 4 parallel operations
COPY DATABASE public TO 'export/' WITH (FORMAT='parquet', PARALLELISM=4);

-- Export all tables' data within time range 2022-04-11 08:00:00~2022-04-11 09:00:00 to export/
COPY DATABASE public TO 'export/' WITH (FORMAT='parquet', START_TIME='2022-04-11 08:00:00', END_TIME='2022-04-11 09:00:00');

-- Import files under export/ directory to database named public.
COPY DATABASE public FROM 'export/' WITH (FORMAT='parquet');

-- Import files using 8 parallel operations
COPY DATABASE public FROM 'export/' WITH (FORMAT='parquet', PARALLELISM=8);
```

## Special reminder for Windows platforms

Please notice that when executing `COPY`/`COPY DATABASE` statements on Windows platforms, backslashes (`\`) in paths should be replaced with `/` for compatibility.

```sql
-- Won't work
COPY tbl TO 'C:\greptimedb\greptimedb_data\copy\output.parquet' WITH (FORMAT = 'parquet');

-- Correct path:
COPY tbl TO 'C:/greptimedb/greptimedb_data/copy/output.parquet' WITH (FORMAT = 'parquet');
```
