---
title: "GreptimeDB Deployment Configuration"
keywords: [configuration, command line options, configuration file, environment variables, default values]
description: Detailed guide on configuring GreptimeDB, including command line options, configuration file options, environment variables, and default values for various components and features.
---

# Configuration

GreptimeDB supports **layered configuration** with the following precedence order (where each item overrides the one below it):

- Greptime command line options
- Configuration file options
- Environment variables
- Default values

You only need to set up the configurations you require.
GreptimeDB will assign default values for any settings not configured.

## How to set up configurations

### Greptime command line options

You can specify several configurations using command line arguments.
For example, to start GreptimeDB in standalone mode with a configured HTTP address:

```shell
greptime standalone start --http-addr 127.0.0.1:4000
```

For all the options supported by the Greptime command line,
refer to the [GreptimeDB Command Line Interface](/reference/command-lines/overview.md).

### Configuration file options

You can specify configurations in a TOML file.
For example, create a configuration file `standalone.example.toml` as shown below:

```toml
[storage]
data_home = "./greptimedb_data"
type = "File"
```

Then, specify the configuration file using the command line argument `-c [file_path]`.

```sh
greptime [standalone | frontend | datanode | flownode | metasrv] start -c config/standalone.example.toml
```

For example, to start in standalone mode:

```bash
greptime standalone start -c standalone.example.toml
```

The server logs unknown TOML keys at the `ERROR` level and ignores them by default. Add `--strict` to the start command to reject such files. For example, remove the obsolete `mysql.runtime_size` and `postgres.runtime_size` before starting in strict mode.

#### Example files

Below are example configuration files for each GreptimeDB component,
including all available configurations.
In actual scenarios,
you only need to configure the required options and do not need to configure all options as in the sample file.

- [standalone](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/standalone.example.toml)
- [frontend](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/frontend.example.toml)
- [datanode](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/datanode.example.toml)
- [flownode](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/flownode.example.toml)
- [metasrv](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/metasrv.example.toml)

### Helm Configurations

When deploying GreptimeDB on Kubernetes using Helm charts,
you can configure certain settings directly in the Helm `values.yaml` file.
Please refer to the [Helm configuration documentation](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md) for all Helm-supported configurations.

For configurations that are available only in the [options](#options) section of this document,
you can [inject complete TOML configuration files](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#injecting-configuration-files) into your deployment.

### Environment variable

Every item in the configuration file can be mapped to environment variables.
For example, to set the `data_home` configuration item for the datanode using an environment variable:

```toml
# ...
[storage]
data_home = "/data/greptimedb"
# ...
```

Use the following shell command to set the environment variable in the following format:

```
export GREPTIMEDB_DATANODE__STORAGE__DATA_HOME=/data/greptimedb
```

#### Environment Variable Rules

- Each environment variable should have the component prefix, for example:
  - `GREPTIMEDB_FRONTEND`
  - `GREPTIMEDB_METASRV`
  - `GREPTIMEDB_DATANODE`
  - `GREPTIMEDB_FLOWNODE`
  - `GREPTIMEDB_STANDALONE`

- Use **double underscore `__`** separators. For example, the data structure `storage.data_home` is transformed to `STORAGE__DATA_HOME`.

The environment variable also accepts lists that are separated by commas `,`, for example:

```
GREPTIMEDB_METASRV__META_CLIENT__METASRV_ADDRS=127.0.0.1:3001,127.0.0.1:3002,127.0.0.1:3003
```

Options whose value is a list of named entries, such as `region_engine`, are addressed by the
entry name instead of its position in the list. You can set the options of a named
engine with environment variables, for example on a datanode:

```sh
export GREPTIMEDB_DATANODE__REGION_ENGINE__MITO__GLOBAL_WRITE_BUFFER_REJECT_SIZE=4GB
```

The variable overrides the field on top of that entry's default value; fields and entries it does
not mention keep their values, and a numeric index is rejected. `region_engine` defaults to `mito`
and `file`, and the `metric` engine is always registered, so addressing `metric` only supplies its
options. As with any other list-valued option, once a `[[region_engine]]` entry appears in the
configuration file the whole list comes from the file, and these variables are ignored for it.

## Options

In this section, we will introduce some main configuration options.
For all options, refer to the [Configuration Reference](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/config.md) on Github.

### Runtime options

GreptimeDB executes background work on several dedicated Tokio runtimes.
These options are valid in all subcommands (`standalone`, `datanode`, `frontend`, and `metasrv`).

```toml
[runtime]
# The number of threads to execute the runtime for global read operations.
# Defaults to max(num_cpus, 2).
global_rt_size = 8

# The number of threads to execute compaction operations.
# Defaults to max(num_cpus / 2, 2).
compact_rt_size = 4

# The maximum number of blocking threads for compaction operations.
# Compaction picker CPU work runs on the compact runtime's blocking thread pool,
# so this limit prevents bursts of compaction planning from consuming all available CPUs.
# Defaults to max(num_cpus / 2, 2). An explicit 0 is clamped to 1.
compact_rt_max_blocking_threads = 4
```

| Option                               | Type    | Default                  | Description                                                                                                                                                                            |
| ------------------------------------ | ------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime.global_rt_size`             | Integer | `max(num_cpus, 2)`       | The number of threads to execute the runtime for global read operations.                                                                                                                |
| `runtime.compact_rt_size`            | Integer | `max(num_cpus / 2, 2)`   | The number of threads to execute compaction operations.                                                                                                                                    |
| `runtime.compact_rt_max_blocking_threads` | Integer | `max(num_cpus / 2, 2)` | The maximum number of blocking threads for compaction operations. Compaction picker CPU work runs on this blocking thread pool. An explicit `0` is clamped to `1`.                          |

#### Experimental query and write scheduling

`[runtime.experimental_workload_scheduler]` configures weighted scheduling for query and write tasks in datanode and standalone. It is disabled by default. Frontend accepts the configuration but does not activate the scheduler.
When both workloads have pending tasks, the scheduler allocates runtime according to their weights. When one workload is idle, the other can use the available time.

```toml
[runtime.experimental_workload_scheduler]
enable = false
query_weight = 2
write_weight = 8
sample_every_polls = 16
```

`query_weight` and `write_weight` default to `2` and `8` and must both be greater than `0`. `sample_every_polls` sets the number of polls between fairness samples, defaults to `16`, and must be greater than `0`.

### Write memory limiter options

Memory limiter options control the total memory used by concurrent write requests across all protocols (HTTP, gRPC, Arrow Flight, and PostgreSQL `COPY FROM STDIN`).
These options are valid in `frontend` and `standalone` subcommands.

```toml
# Maximum total memory for all concurrent write request bodies and messages
# Set to 0 to disable the limit (unlimited by default)
max_in_flight_write_bytes = "1GB"

# Policy when write bytes quota is exhausted
# Options: "wait" (default, 10s timeout), "wait(<duration>)" (e.g., "wait(30s)"), "fail"
write_bytes_exhausted_policy = "wait"
```

| Option                          | Type   | Default | Description                                                                                                                                                                                                                                           |
| ------------------------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `max_in_flight_write_bytes`     | String | `0`    | Maximum total memory for all concurrent write request bodies and messages (HTTP, gRPC, Flight, PostgreSQL `COPY FROM STDIN`). Set to `0` to disable the limit (unlimited). Supports units: `B`, `KB`, `MB`, `GB`, etc. Example: `1GB` limits total concurrent writes to 1GB. |
| `write_bytes_exhausted_policy`  | String | `wait` | Policy when write bytes quota is exhausted. Options: `wait` (default, waits up to 10 seconds), `wait(<duration>)` (custom timeout, e.g., `wait(30s)`), `fail` (immediately reject the request).                                             |

The quota also covers retained decoder buffers and estimated memory for converting ordinary table batches from Protobuf to Arrow. The batch must fit alongside the request's existing reservations. Conversion never waits for extra memory. With a wait policy, temporary contention returns a retryable error. Reduce the batch size if a single request exceeds the limit.

<AnchorAlias id="datanode-query-concurrency-limit" />

### Query concurrency limit

These options apply to `datanode` and `standalone`. The limit counts concurrent region-read streams. One query can consume multiple slots.
A slot is held until its stream finishes or closes. When the limit is reached, a new stream waits for a slot; the query fails if the wait times out.

```toml
max_concurrent_queries = 0
concurrent_query_limiter_timeout = "100ms"
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `max_concurrent_queries` | Integer | `0` | Maximum concurrent region-read streams per process. `0` disables the limit. |
| `concurrent_query_limiter_timeout` | String | `100ms` | Maximum wait for an available slot. |

### Protocol options

Protocol options are valid in `frontend` and `standalone` subcommands,
specifying protocol server addresses and other protocol-related options.
In particular, `http.enable_api_server` lets you start a dedicated public HTTP API server that serves only the `/v1` APIs and `/dashboard`, while keeping the main HTTP server for internal and operational endpoints.
This separation is useful when you want to expose GreptimeDB to end users or applications without also exposing admin paths such as health, metrics, config, or debug endpoints.
To use it, set `http.enable_api_server = true` and configure `http.api_server_addr` to the address you want to expose externally, while keeping `http.addr` private for operator access.

:::tip NOTE
The HTTP protocol configuration is available for all GreptimeDB components: `frontend`, `datanode`, `flownode`, and `metasrv`.
:::

Below is an example configuration with default values.
You can change the values or disable certain protocols in your configuration file.
For example, to disable OpenTSDB protocol support, set the `enable` parameter to `false`.
Note that HTTP and gRPC protocols cannot be disabled for the database to function correctly.

```toml
[http]
addr = "127.0.0.1:4000"
timeout = "0s"
body_limit = "64MB"
enable_cors = true
# cors_allowed_origins = ["https://example.com"]  # Optional: customize allowed origins
# Enable the dedicated public HTTP API server (serves /v1 and /dashboard only)
enable_api_server = false
api_server_addr = "127.0.0.1:4006"
[grpc]
bind_addr = "127.0.0.1:4001"
runtime_size = 8
enable_cors = false
# cors_allowed_origins = ["https://example.com"]  # Optional: restrict gRPC-Web origins; empty allows any

[grpc.tls]
mode = "disable"
cert_path = ""
key_path = ""
watch = false

[mysql]
enable = true
addr = "127.0.0.1:4002"
keep_alive = "0s"
prepared_stmt_cache_size = 10000

[mysql.tls]
mode = "disable"
cert_path = ""
key_path = ""
watch = false

[postgres]
enable = true
addr = "127.0.0.1:4003"
keep_alive = "0s"
# Maximum size of a COPY ... FROM STDIN payload that is buffered until the copy completes (influxdb, otlp, promwrite formats)
max_copy_in_payload = "64MB"

[postgres.tls]
mode = "disable"
cert_path = ""
key_path = ""
watch = false

[opentsdb]
enable = true

[influxdb]
enable = true
# Default merge mode for tables automatically created by InfluxDB protocol.
# Available values: "last_non_null", "last_row".
default_merge_mode = "last_non_null"

[jaeger]
enable = true

[otlp]
enable = true
trace_ingest_chunk_size = 512
store_exemplars = false

[prom_store]
enable = true
with_metric_engine = true
prom_validation_mode = "strict"
store_exemplars = false
```

Prometheus Remote Write 2.0 native histograms and cumulative or delta OTLP/HTTP
exponential histograms are ingested by default when their respective protocols
are enabled. See [Query Delta Exponential Histograms](/user-guide/ingest-data/for-observability/opentelemetry.md#query-delta-exponential-histograms)
for raw delta query semantics.

`prom_store.store_exemplars` controls exemplar storage for Prometheus Remote Write
v1 and v2. `otlp.store_exemplars` independently controls exemplar storage for
OTLP metrics. Storing exemplars requires
`prom_store.with_metric_engine = true` and a logical metric table for the source
metric. When storage is disabled for a protocol, GreptimeDB skips new exemplars
and ingests metric points as usual. Previously stored exemplars remain queryable
at `/v1/prometheus/api/v1/query_exemplars`.

The following table describes the options in detail:

| Option     | Key                  | Type    | Description                                                                                                                                                                                                                                                                                                                                                                                |
| ---------- | -------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| http       |                      |         | HTTP server options                                                                                                                                                                                                                                                                                                                                                                        |
|            | addr                 | String  | Server address, "127.0.0.1:4000" by default                                                                                                                                                                                                                                                                                                                                                |
|            | timeout              | String  | HTTP request timeout. Set to `0s` to disable timeout (default: "0s"). See [Server-side write batching](#server-side-write-batching) for its behavior when batching is enabled. |
|            | body_limit           | String  | HTTP max body size, "64MB" by default                                                                                                                                                                                                                                                                                                                                                      |
|            | enable_cors          | Boolean | Whether to enable HTTP CORS support, true by default. |
|            | cors_allowed_origins | Array   | Customized allowed origins for HTTP CORS. |
|            | enable_api_server    | Boolean | Whether to start the dedicated public HTTP API server. This server serves only the `/v1` APIs and `/dashboard`, making it safe to expose to end users. The main HTTP server (`addr`) is intended for internal use. Disabled by default; set to `true` to enable. |
|            | api_server_addr      | String  | The address to bind the dedicated public HTTP API server, `"127.0.0.1:4006"` by default. Only takes effect when `enable_api_server` is `true`. |
| grpc       |                      |         | gRPC server options                                                                                                                                                                                                                                                                                                                                                                        |
|            | bind_addr            | String  | The address to bind the gRPC server, "127.0.0.1:4001" by default                                                                                                                                                                                                                                                                                                                           |
|            | runtime_size         | Integer | The number of server worker threads, 8 by default                                                                                                                                                                                                                                                                                                                                          |
|            | enable_cors          | Boolean | Whether to enable CORS for gRPC-Web calls from browsers. Only the frontend's public gRPC server honors it, including the `standalone` mode; the internal gRPC server (`internal_grpc`) never serves CORS. Disabled by default.                                                                                                                                                             |
|            | cors_allowed_origins | Array   | Exact origins allowed for gRPC-Web CORS, for example `https://example.com`, matched verbatim (include the scheme and omit any trailing slash). Only takes effect when `enable_cors = true`. An empty list (the default) allows any origin; use `[]`, not `["*"]`, which fails startup.                                                                                                     |
|            | max_connection_age   | String  | Maximum lifetime of a gRPC connection that the server keeps it. Refer to ["MAX_CONNECTION_AGE"](https://grpc.io/docs/guides/keepalive/) for details. Defaults to not set. Example: "1h" for 1 hour, "30m" for 30 minutes                                                                                                                                                                   |
|            | flight_compression   | String  | Compression mode for frontend side Arrow IPC service. Available options: `none`: disable all compression, `transport`: only enable gRPC transport compression (zstd), `arrow_ipc`: only enable Arrow IPC compression (lz4), `all`: enable all compression. Default value is `arrow_ipc`.                                                                                                        |
| mysql      |                      |         | MySQL server options                                                                                                                                                                                                                                                                                                                                                                       |
|            | enable               | Boolean | Whether to enable MySQL protocol, true by default                                                                                                                                                                                                                                                                                                                                          |
|            | addr                 | String  | Server address, "127.0.0.1:4002" by default                                                                                                                                                                                                                                                                                                                                                |
|            | keep_alive           | String  | Server-side keep-alive time. Set to `0s` to disable. |
|            | prepared_stmt_cache_size | Integer | Maximum entries in the MySQL prepared statement cache, 10000 by default. |
| influxdb   |                      |         | InfluxDB Protocol options                                                                                                                                                                                                                                                                                                                                                                  |
|            | enable               | Boolean | Whether to enable InfluxDB protocol in HTTP API, true by default                                                                                                                                                                                                                                                                                                                           |
|            | default_merge_mode   | String  | Default merge mode for tables automatically created by InfluxDB protocol. Available values: `last_non_null`, `last_row`. Default: `last_non_null`                                                                                                                                                                                                                                           |
| opentsdb   |                      |         | OpenTSDB Protocol options                                                                                                                                                                                                                                                                                                                                                                  |
|            | enable               | Boolean | Whether to enable OpenTSDB protocol in HTTP API, true by default                                                                                                                                                                                                                                                                                                                           |
| jaeger     |                      |         | Jaeger protocol options |
|            | enable               | Boolean | Whether to enable Jaeger protocol in HTTP API, true by default. |
| otlp       |                      |         | OpenTelemetry protocol options |
|            | enable               | Boolean | Whether to enable OpenTelemetry protocol in HTTP API, true by default. |
|            | trace_ingest_chunk_size | Integer | Maximum spans per trace ingest chunk. Set to `0` to disable splitting. |
|            | trace_aux_cache_size | String | Per-Frontend budget for cached trace service and operation keys across databases. Defaults to 1/128 of host or pod memory, at least 32 MiB. Set to `0` to disable. |
|            | experimental_enable_resource_info | Boolean | Whether to synthesize the `greptime_otel_resource_info` table from the resource attributes of OTLP metrics, so metrics-only services reach the [semantic graph](/user-guide/semantic-layer/semantic-graph.md). `false` by default. |
|            | store_exemplars | Boolean | Store exemplars from OTLP metrics received over HTTP or PostgreSQL `COPY`. Defaults to `false`. |
| prom_store |                              |         | Prometheus remote storage options. |
|            | enable                       | Boolean | Whether to enable Prometheus Remote Write and read in HTTP API, true by default                                                                                                                                                                                                                                                                                                            |
|            | with_metric_engine           | Boolean | Use the metric engine for new metric tables created by Prometheus Remote Write or OTLP metrics over HTTP or PostgreSQL `COPY`. Defaults to `true`. |
|            | prom_validation_mode         | String  | Controls UTF-8 decoding of Prometheus Remote Write 1.0 label values. `strict` (default) rejects invalid UTF-8. `lossy` and `unchecked` replace it with U+FFFD. Label names are validated separately. Remote Write 2.0 ignores this option and rejects invalid UTF-8 in its symbol table. |
|            | store_exemplars | Boolean | Store exemplars from Prometheus Remote Write 1.0 and 2.0 received over HTTP or PostgreSQL `COPY`. Defaults to `false`. |
| postgres   |                      |         | PostgresSQL server options                                                                                                                                                                                                                                                                                                                                                                 |
|            | enable               | Boolean | Whether to enable PostgresSQL protocol, true by default                                                                                                                                                                                                                                                                                                                                    |
|            | addr                 | String  | Server address, "127.0.0.1:4003" by default                                                                                                                                                                                                                                                                                                                                                |
|            | keep_alive           | String  | Server-side keep-alive time. Set to `0s` to disable. |
|            | max_copy_in_payload  | String  | Maximum size of a `COPY ... FROM STDIN` payload that is buffered until the copy completes, like an HTTP request body: the `influxdb`, `otlp` (all signals), and `promwrite` formats, whether or not the statement names a table. `64MB` by default; the `csv`, `jsonl`, and `arrow` formats stream and are not bound by it. Accepts `B`, `KB`, `KiB`, `MB`, `MiB`, `GB`, `GiB`, `TB`, `TiB`, `PB`, `PiB`. Set to `0` to disable the limit; any other value must be at least one byte. See [Payload size and memory limits](/user-guide/protocols/postgresql-copy-in.md#payload-size-and-memory-limits). |

Set the top-level `auto_create_physical_table_timestamp_unit` on Frontend or Standalone to choose the time index unit for new, automatically created Metric Engine physical tables. Options are `Second`, `Millisecond` (default), `Microsecond` and `Nanosecond`. New logical tables inherit the physical table's unit. Changing this setting does not alter existing tables or increase the precision sent by a client.

For MySQL, Postgres and gRPC interface, TLS can be configured to enable transport
layer security.

| Option                                    | Key         | Type    | Description                                                   |
| ----------------------------------------- | ----------- | ------- | ------------------------------------------------------------- |
| `mysql.tls`, `postgres.tls` or `grpc.tls` |             |         | TLS configuration for MySQL and Postgres                      |
|                                           | `mode`      | String  | TLS mode, options are `disable`, `prefer` and `require`       |
|                                           | `cert_path` | String  | File path for TLS certificate                                 |
|                                           | `key_path`  | String  | File path for TLS private key                                 |
|                                           | `watch`     | Boolean | Watch file system changes and reload certificate and key file. Auto reload is not supported by `grpc.tls`; keep `grpc.tls.watch` set to `false`. |

#### HTTP TLS

All components can serve HTTPS. Configure each component separately. The `--tls-*` command-line flags do not configure HTTP.

```toml
[http.tls]
mode = "require"
cert_path = "/path/to/server.crt"
key_path = "/path/to/server.key"
```

`disable` (default) and `prefer` serve plain HTTP. `require`, `verify_ca` and `verify_full` serve HTTPS only. These settings cover both `http.addr` and the optional `http.api_server_addr`. Update health checks and metrics scrapers to use HTTPS on the main listener. HTTP does not verify client certificates or reload certificates automatically. Restart the component after replacing its certificate or key.

### Server-side write batching

You can configure write batching in the standalone or frontend configuration file. The following example enables batching for InfluxDB writes to ordinary tables:

```toml
[pending_rows_batcher]
protocols = ["influxdb"]
pending_rows_flush_interval = "500ms"
```

See [Server-side write batching](/user-guide/deployments-administration/performance-tuning/write-batching.md) for supported protocols and batching behavior.

### Query options

The `query` options are valid in standalone, datanode and frontend modes, which controls the query engine's behavior.

The following table describes the options in detail:

| Option      | Key     | Type | Description                                                                         |
| ----------- | ------- | ---- | ----------------------------------------------------------------------------------- |
| parallelism | Integer | `0`  | Parallelism of the query engine. Default to 0, which means the number of CPU cores. |

A sample configuration:

```toml
[query]
parallelism = 0
```

For a single MySQL or PostgreSQL connection, use [`SET` and `SHOW VARIABLES`](/reference/sql/show.md#show-variables) to override and inspect supported query options. The session value of `query.parallelism` must be between `1` and `1024`. The automatic value `0` is valid only in the server configuration.

#### Native PromQL and query caches

These experimental options are disabled by default.

On Frontend or Standalone, set `query.experimental_native_promql = true` to use the native engine for compatible PromQL queries. A session or request can override this default. See [Native PromQL](/user-guide/query-data/promql.md#native-promql).

**PromQL range results.** On each Frontend or Standalone instance, enable the local cache for eligible range queries. For example, `rate(http_requests_total[5m])` can use it. Instant queries and bare selectors such as `http_requests_total` bypass it.

```toml
[promql_rollup_cache]
enable = true
tail = "5m"
ttl = "30m"
```

- `tail` excludes points at or after the current wall-clock time minus `tail`, regardless of the query end time.
- `ttl` limits how long a result can be served after the original read. Writes do not invalidate cached results. Late data and backfills can remain invisible for up to `ttl`. Use `nocache=true` on `query_range` for a fresh read. This bypass leaves the old entry in place. To clear the cache after a backfill, send `POST /debug/reset_promql_rollup_cache` to **each** instance on its main HTTP listener. This route is available only when the cache is enabled and uses the same authentication as other `/debug` routes.
- `max_bytes` defaults to 1/128 of host or pod memory, with a minimum of 32 MiB and a maximum of 8 GiB. The fallback is 32 MiB if memory detection fails.

**Partial aggregations.** On Datanode or Standalone, set `query.experimental_slice_agg_cache = true` to reuse partial results for eligible aggregations over bounded time ranges on Mito tables. Metric Engine scans bypass this cache. A request can override the setting with `x-greptime-hints: query.experimental_slice_agg_cache=true`. A slice is reused only if the scanner reports an unchanged data fingerprint. Changed slices are recomputed.

| Key under `[query]` | Default behavior |
| --- | --- |
| `experimental_slice_agg_cache_size` | 1/16 of system memory, capped at 512 MiB. Falls back to 256 MiB if memory detection fails. |
| `experimental_slice_agg_cache_slice_width` | Windows under 1 hour bypass the cache. Slice widths are 5 minutes from 1 hour, 15 minutes from 6 hours and 30 minutes from 3 days. The engine can widen slices to fit time buckets or limit the number of slices. Set a duration to override automatic selection. |
| `experimental_slice_agg_cache_idle_timeout` | Drop entries after `1h` without a read. |

#### Experimental disk spilling and memory allocation

These `[query]` options apply to standalone, datanode, and frontend.
`memory_pool_size` accepts an absolute size such as `"2GiB"` or a percentage such as `"50%"`. Percentages use the cgroup memory limit, or total host memory when no cgroup limit is set. It is unlimited by default; set `memory_pool_size = "0"` or `memory_pool_size = "unlimited"` to disable the limit.

| Option | Default | Description |
| --- | --- | --- |
| `experimental_memory_pool_policy` | `"greedy"` | `greedy` allocates memory in request order. `fair` divides memory remaining after unspillable reservations among spillable reservations. Applies when `memory_pool_size` is a nonzero limit. |
| `experimental_spill_mode` | `"default"` | `default` uses DataFusion's default OS temporary directory. `custom` enables the path, quota, and compression settings. `disabled` rejects spill-file creation, causing queries that need to spill to fail. |
| `experimental_spill_path` | Unset | Spill directory. Applies in `custom` mode; uses the OS temporary directory when unset. |
| `experimental_spill_max_temp_directory_size` | `"1GiB"` | Maximum total spill-file size. Applies in `custom` mode. |
| `experimental_spill_compression` | `"uncompressed"` | `uncompressed`, `lz4_frame`, or `zstd`. Applies in `custom` mode. |

Example configuration:

```toml
[query]
memory_pool_size = "2GiB"
experimental_memory_pool_policy = "fair"
experimental_spill_mode = "custom"
experimental_spill_path = "/var/lib/greptimedb/spill"
experimental_spill_max_temp_directory_size = "10GiB"
experimental_spill_compression = "zstd"
```

#### SQL access to remote storage

Configure these options on Frontends and Datanodes, or on the standalone server. They apply to object storage accessed by `COPY`, database export/import, and external tables. Frontends check SQL statements and Datanodes enforce the policy when scanning external tables.

```toml
[query]
remote_allowed_hosts = ["storage.example.com:9000"]
allow_server_credentials = false
```

- `remote_allowed_hosts` defaults to an empty list, which allows any host. Use hostnames or wildcard subdomains such as `*.example.com` (excludes the parent domain). Add a port to restrict the match to that port. A nonempty list disables redirects and checks every request, including requests for credentials. Include the endpoints your client needs, such as `oauth2.googleapis.com` for GCS service accounts or `*.oss-<region>.aliyuncs.com` for OSS. Keep instance metadata and internal management services off the list because the policy allows all paths on a matching host.
- `allow_server_credentials` defaults to `true`. Set it to `false` to require credentials in SQL connection options, or `allow_anonymous = 'true'` for anonymous OSS access. For deployments accepting untrusted SQL, set both options as in the example and list only the required hosts.

### Storage options

The `storage` options are valid in datanode and standalone mode, which specify the database data directory and other storage-related options.

Datanode and Standalone probe each non-File store at startup, including entries in `[[storage.providers]]`. The probe is enabled by default (`storage.probe_on_startup = true`). It writes, reads, overwrites, lists and deletes a temporary object under `.greptime_probe/` at the store root. A failed probe stops startup. If credentials are intentionally restricted to a narrower prefix, verify the required operations there before setting `probe_on_startup = false` in `[storage]`. This disables checks for all providers.

GreptimeDB supports storing data in local file system, AWS S3 and compatible services (including MinIO, RustFS, digitalocean space, Tencent Cloud Object Storage(COS), Baidu Object Storage(BOS) and so on), Azure Blob Storage, Aliyun OSS, and Hadoop Distributed File System (HDFS).

| Option  | Key                       | Type    | Description                                                                      |
| ------- | ------------------------- | ------- | -------------------------------------------------------------------------------- |
| storage |                           |         | Storage options                                                                  |
|         | type                      | String  | Storage type, supports "File", "S3", "Gcs", "Azblob", "Oss", and "Hdfs".         |
| File    |                           |         | Local file storage options, valid when type="File"                               |
|         | data_home                 | String  | Database storage root directory, "./greptimedb_data" by default                  |
|         | copy_root                 | String  | Root directory for standalone SQL access to local files (default `<data_home>/copy`). Relative paths in `COPY` and external tables are resolved below this directory; absolute paths are accepted only when they fall inside it. Distributed deployments always reject local-file SQL access. See [Migrate Local SQL File Access](/user-guide/deployments-administration/migrate-local-sql-file-access.md) for upgrade guidance. |
| S3      |                           |         | AWS S3 storage options, valid when type="S3"                                     |
|         | name                      | String  | The storage provider name, default is `S3`                                       |
|         | bucket                    | String  | The S3 bucket name                                                               |
|         | root                      | String  | The root path in S3 bucket                                                       |
|         | endpoint                  | String  | The API endpoint of S3                                                           |
|         | region                    | String  | The S3 region                                                                    |
|         | access_key_id             | String  | The S3 access key id                                                             |
|         | secret_access_key         | String  | The S3 secret access key                                                         |
|         | enable_virtual_host_style | Boolean | Send API requests in virtual host style instead of path style. Default is false. |
| Oss     |                           |         | Aliyun OSS storage options, valid when type="Oss"                                |
|         | name                      | String  | The storage provider name, default is `Oss`                                      |
|         | bucket                    | String  | The OSS bucket name                                                              |
|         | root                      | String  | The root path in OSS bucket                                                      |
|         | endpoint                  | String  | The API endpoint of OSS                                                          |
|         | access_key_id             | String  | The OSS AccessKey ID                                                             |
|         | access_key_secret         | String  | The OSS AccessKey Secret                                                         |
| Azblob  |                           |         | Azure Blob Storage options, valid when type="Azblob"                             |
|         | name                      | String  | The storage provider name, default is `Azblob`                                   |
|         | container                 | String  | The container name                                                               |
|         | root                      | String  | The root path in container                                                       |
|         | endpoint                  | String  | The API endpoint of Azure Blob Storage                                           |
|         | account_name              | String  | The account name of Azure Blob Storage                                           |
|         | account_key               | String  | The access key                                                                   |
|         | sas_token                 | String  | The shared access signature                                                      |
| Gcs     |                           |         | Google Cloud Storage options, valid when type="Gcs"                              |
|         | name                      | String  | The storage provider name, default is `Gcs`                                      |
|         | root                      | String  | The root path in the GCS bucket                                                      |
|         | bucket                    | String  | The GCS bucket name                                                              |
|         | scope                     | String  | The GCS service scope                                                            |
|         | credential_path           | String  | The GCS credentials path                                                         |
|         | endpoint                  | String  | The API endpoint of GCS                                                          |
| Hdfs | | | HDFS storage options, valid when `type="Hdfs"`. |
| | name | String | Storage provider name. |
| | root | String | Data root in HDFS. |
| | name_node | String | NameNode URI, such as `hdfs://127.0.0.1:9000`. |
| | options | Map | String key-value options passed to the HDFS client. |

A file storage sample configuration:

```toml
[storage]
data_home = "./greptimedb_data"
type = "File"
```

A S3 storage sample configuration:

```toml
[storage]
type = "S3"
bucket = "test_greptimedb"
root = "/greptimedb"
access_key_id = "<access key id>"
secret_access_key = "<secret access key>"
```

#### HDFS

`datanode` and `standalone` support HDFS for data files through the `Hdfs` backend. Official default builds include HDFS support; custom builds require the `hdfs-object-store` feature.

```toml
[storage]
type = "Hdfs"
root = "/greptimedb"
name_node = "hdfs://127.0.0.1:9000"

[storage.options]
"dfs.client.block.write.replace-datanode-on-failure.enable" = "true"
```

#### Aliyun OSS credentials

Aliyun OSS uses the first available credentials in the following order:

1. AccessKey configured in `storage`.
2. AccessKey from environment variables.
3. OIDC credentials (`AssumeRoleWithOIDC`), including RRSA roles configured for ACK.
4. ECS RAM Role credentials from instance metadata.

On ACK, if both RRSA and ECS RAM Role credentials are available, OSS uses the
RRSA role. You do not need to set `ALIBABA_CLOUD_ECS_METADATA_DISABLED=true` to
select it.

### Storage http client

`[storage.http_client]` sets the options for the http client that is used to send requests to the storage service.

Only applied for storage types "S3", "Oss", "Azblob" and "Gcs".

| Key                      | Type    | Default            | Description                                                                                                                                        |
| ------------------------ | ------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pool_max_idle_per_host` | Integer | `1024` | The maximum idle connection per host allowed in the pool.                                                                                          |
| `connect_timeout`        | String  | `30s` | The timeout for only the connect phase of a http client.                                                                                           |
| `timeout`                | String  | `30s` | The total request timeout, applied from when the request starts connecting until the response body has finished. Also considered a total deadline. |
| `pool_idle_timeout`      | String  | `90s` | The timeout for idle sockets being kept-alive.                                                                                                     |

### Storage engine provider

`[[storage.providers]]` setups the table storage engine providers. Based on these providers, you can create a table with a specified storage, see [create table](/reference/sql/create.md#create-table):

```toml
# Allows using multiple storages
[[storage.providers]]
name = "S3"
type = "S3"
bucket = "test_greptimedb"
root = "/greptimedb"
access_key_id = "<access key id>"
secret_access_key = "<secret access key>"

[[storage.providers]]
name = "Gcs"
type = "Gcs"
bucket = "test_greptimedb"
root = "/greptimedb"
credential_path = "<gcs credential path>"
```

All configured providers' names can be used as the `storage` option when creating tables.

For storage from the same provider, if you want to use different S3 buckets as storage engines for different tables, you can set different `name` values and specify the `storage` option when creating the table.

### Object storage cache

When using remote storage services like AWS S3, Alibaba Cloud OSS, or Azure Blob Storage, fetching data during queries can be time-consuming. To address this, GreptimeDB provides a write cache mechanism to speed up repeated data access.

You can configure the cache size and behavior in the mito config if you don't want to use the default values.

```toml
[[region_engine]]
[region_engine.mito]

write_cache_size = "10GiB"
# Download files from object storage to fill the cache on write cache miss
enable_refill_cache_on_read = true
```

By default, GreptimeDB automatically downloads files from object storage to fill the write cache when there's a cache miss during queries (`enable_refill_cache_on_read = true`). This improves subsequent query performance by keeping frequently accessed data in the write cache. You can disable this behavior by setting `enable_refill_cache_on_read = false` if you want to minimize network traffic or storage costs.

Read [Performance Tuning Tips](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md) for more detailed info.

### WAL options

GreptimeDB supports four WAL storage options—Local WAL, Remote WAL, Object Store WAL (experimental in standalone mode; [cluster mode](/enterprise/deployments-administration/object-store-wal.md) is an Enterprise preview), and Noop WAL. See the [WAL Overview](/user-guide/deployments-administration/wal/overview.md) for a comparison of the options. For detailed configurations, refer to the [Local WAL](/user-guide/deployments-administration/wal/local-wal.md), [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md), [Object Store WAL](/user-guide/deployments-administration/wal/object-store-wal.md), and [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md) documentation.

### Logging options

`frontend`, `metasrv`, `datanode` and `standalone` can all configure log and tracing related parameters in the `[logging]` section:

```toml
[logging]
dir = "./greptimedb_data/logs"
level = "info"
enable_otlp_tracing = false
enable_per_region_metrics = false
otlp_endpoint = "http://localhost:4318/v1/traces"
otlp_export_protocol = "http"
append_stdout = true
enable_file_logging = true
max_log_dir_size = "0B"
[logging.tracing_sample_ratio]
default_ratio = 1.0
```

- `dir`: Log output directory. All components resolve an empty `dir` to a default directory: datanode, standalone, and metasrv use their respective `<data_home>/logs`; frontend and flownode use `./greptimedb_data/logs`.
- `level`: output log level, available log level are `info`, `debug`, `error`, `warn`, the default level is `info`.
- `enable_otlp_tracing`: whether to turn on tracing, not turned on by default.
- `enable_per_region_metrics`: whether to expose Prometheus per-region query load metrics, including `greptime_mito_region_query_cpu_time` and `greptime_mito_region_query_scanned_bytes`. This option is disabled by default because it creates one time series per region. Query stats reported through heartbeats and exposed in `INFORMATION_SCHEMA.REGION_STATISTICS` are not controlled by this option.
- `otlp_endpoint`: The OTLP endpoint for exporting traces. Defaults to `http://localhost:4318/v1/traces` when `otlp_export_protocol` is `http`, and `http://localhost:4317` when it is `grpc`. An endpoint without a scheme is prefixed with `http://`.
- `otlp_export_protocol`: The OTLP export protocol for traces. Available values: `http` (HTTP with binary protobuf) and `grpc`. Defaults to `http`.
- `otlp_headers`: Additional HTTP headers sent with OTLP export requests, configured as key-value pairs in the `[logging.otlp_headers]` table. Only takes effect when `otlp_export_protocol` is `http`.
- `append_stdout`: Whether to append logs to stdout. Defaults to `true`.
- `enable_file_logging`: Whether to write log files. Defaults to `true`; set to `false` to disable file output.
- `max_log_dir_size`: The maximum total size of managed log files in `dir`. Old closed log files are removed before writing when necessary, while active files may exceed the limit. Set to `0B` to disable. A nonzero limit requires permission to create symbolic links in the log directory. On Windows, enable Developer Mode or leave the limit at `0B`.
- `tracing_sample_ratio`: This field can configure the sampling rate of tracing. How to use `tracing_sample_ratio`, please refer to [How to configure tracing sampling rate](/user-guide/deployments-administration/monitoring/tracing.md#guide-how-to-configure-tracing-sampling-rate).

How to use distributed tracing, please reference [Tracing](/user-guide/deployments-administration/monitoring/tracing.md#tutorial-use-jaeger-to-trace-greptimedb)

### Pipeline options

The `[pipeline]` section configures pipeline caching and VRL host access for `frontend` and `standalone`:

```toml
[pipeline]
cache_ttl = "10s"
allow_vrl_host_access = false
```

- `cache_ttl`: Time to live of the local pipeline cache, `10s` by default. In a cluster, a pipeline created or deleted on one Frontend takes effect on the other Frontends after at most this duration. A longer TTL reduces reads of the `greptime_private.pipelines` table and increases that delay.
- `allow_vrl_host_access`: Whether VRL can access the server environment, filesystem, hostname, local timezone, network, and logs. Defaults to `false`. Applies to pipeline creation, execution, and dry-runs, including stored pipelines; pipeline YAML cannot override it. Set to `true` only for trusted pipeline authors. Changes require a restart; use the same setting on all Frontends in a cluster. See [VRL host access](/reference/pipeline/pipeline-config.md#vrl-host-access) for restricted functions and upgrade considerations.

### Event recording

Recorded events are stored in the `greptime_private.events` system table.

```toml
[event_recorder]
# TTL of the events table. Defaults to 90 days.
ttl = "90d"

# Omit this option to record all current and future event types.
# Use an empty array to disable event recording.
event_types = ["create_table", "drop_table"]
```

- `ttl`: The TTL of the events table. The default is `90d`.
- `event_types`: The event types to record. When omitted, all current and future event types are recorded. Set it to `[]` to disable event recording.

Standalone supports the following event types:

```text
create_database, alter_database, drop_database,
create_flow, drop_flow,
create_table, create_logical_tables, alter_table, alter_logical_tables,
drop_table, undrop_table, purge_dropped_table, truncate_table,
create_view, drop_view, admin_function,
reconcile_catalog, reconcile_database, reconcile_table, reconcile_logical_tables
```

`undrop_table` and `purge_dropped_table` require GreptimeDB Enterprise.

In distributed deployments, the Frontend supports the following event type:

```text
admin_function
```

Metasrv supports the following event types:

```text
region_migration,
create_database, alter_database, drop_database,
create_flow, drop_flow,
create_table, create_logical_tables, alter_table, alter_logical_tables,
drop_table, undrop_table, purge_dropped_table, truncate_table,
create_view, drop_view,
repartition, repartition_group,
batch_gc, wal_prune,
reconcile_catalog, reconcile_database, reconcile_table, reconcile_logical_tables
```

`undrop_table` and `purge_dropped_table` require GreptimeDB Enterprise.

### Region engine options

The parameters corresponding to different storage engines can be configured for `datanode` and `standalone` in the `[region_engine]` section. The default configuration lists the `mito` and `file` engines; the `metric` engine is always registered, so naming it only supplies its options rather than enabling the engine. Declare each engine type only once. Duplicate entries prevent startup.

You can also set options for a named engine using [environment variables](#environment-variable-rules).

Frequently used options:

```toml
[[region_engine]]
[region_engine.mito]
num_workers = 8
manifest_checkpoint_distance = 10
max_background_flushes = 4
max_background_compactions = 2
max_background_purges = 4
auto_flush_interval = "10m"
global_write_buffer_size = "1GB"
global_write_buffer_reject_size = "2GB"
default_region_write_buffer_size = "0"
sst_meta_cache_size = "512MB"
vector_cache_size = "512MB"
page_cache_size = "512MB"
write_cache_size = "5GB"
write_cache_ttl = "8h"
scan_memory_limit = "30%"
scan_memory_mode = "basic"
scan_memory_on_exhausted = "fail"
min_compaction_interval = "0m"
schedule_compaction_after_edit = true
default_flat_format = true
experimental_metadata_aggr = true
sst_write_buffer_size = "8MB"
max_concurrent_scan_files = 384

[region_engine.mito.index]
build_mode = "sync"
aux_path = ""
staging_size = "2GB"
staging_ttl = "7d"
metadata_cache_size = "64MiB"
content_cache_size = "128MiB"
content_cache_page_size = "64KiB"
result_cache_size = "128MiB"

[region_engine.mito.inverted_index]
create_on_flush = "auto"
create_on_compaction = "auto"
apply_on_query = "auto"
mem_threshold_on_create = "auto"
intermediate_path = ""
```

Mito selects the memtable implementation for each Region according to its table options and SST format. When `default_flat_format` is `true`, Regions without an explicit `sst_format` use flat SSTs and the bulk memtable. Configure `memtable.type` as a database or table option; `[region_engine.mito.memtable]` is not an engine setting. See [table options](/reference/sql/create.md#table-options).

Available options:

| Key                                      | Type    | Default       | Descriptions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | ------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `num_workers`                            | Integer | `Auto`        | Number of region workers (default: 1/2 of cpu cores). |
| `manifest_checkpoint_distance`           | Integer | `10`          | Number of meta action updated to trigger a new checkpoint for the manifest.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `compress_manifest`                      | Bool    | `false`      | Whether to compress manifest and checkpoint file by gzip.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `max_background_flushes`                 | Integer | `Auto` | Max number of running background flush jobs (default: 1/2 of cpu cores).                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `max_background_compactions` | Integer | Auto | Maximum number of local SST compaction jobs that can run concurrently across all Regions on a Datanode or Standalone instance. Background bulk memtable compaction has a separate limit of the same size. Defaults to 1/4 of the CPU cores. Manual compaction uses the parallelism specified in the request, capped by `max_background_compactions`. |
| `max_background_purges`                | Integer | `Auto` | Max number of running background purge jobs (default: cpu cores).                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `auto_flush_interval`                    | String  | `10m`          | Interval to auto flush a region if it has not flushed yet. Can be overridden per table with the [`auto_flush_interval` table option](/reference/sql/create.md#table-options).                                                                                                                                                                                                                                                                                                                       |
| `global_write_buffer_size`               | String  | Auto          | Global write buffer size for all regions. If not set, it's default to 1/8 of OS memory with a max limitation of 1GB.                                                                                                                                                                                                                                                                                                                                                                               |
| `global_write_buffer_reject_size`        | String  | Auto          | Global write buffer size threshold to reject write requests. If not set, it's default to 2 times of `global_write_buffer_size`                                                                                                                                                                                                                                                                                                                                                                     |
| `default_region_write_buffer_size`       | String  | `0`           | Default per-region write buffer stall threshold. For a positive value, GreptimeDB schedules a flush when mutable memtable usage reaches half the value, stalls writes at the value, and rejects writes at twice the value. Setting it to `0` disables the default per-region limit. A table's `write_buffer_size` overrides this value, including an explicit `0` that disables the limit for that table.                                                                                                                                                              |
| `sst_meta_cache_size`                    | String  | Auto          | Cache size for SST metadata. Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/8 of OS memory with a max limitation of 512MB.                                                                                                                                                                                                                                                                                                                                                |
| `vector_cache_size`                      | String  | Auto          | Cache size for vectors and arrow arrays. Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 512MB.                                                                                                                                                                                                                                                                                                                                   |
| `page_cache_size`                        | String  | Auto          | Cache size for pages of SST row groups. Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/8 of OS memory.                                                                                                                                                                                                                                                                                                                                                                    |
| `write_cache_size`                       | String  | `5GiB`        | Capacity for write cache. If your disk space is sufficient, it is recommended to set it larger.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `write_cache_ttl`                        | String  | Unset | TTL for write cache. Cached files that are not accessed within this duration are evicted. If unset, files are evicted only when the cache is full. |
| `preload_index_cache`                    | Bool    | `true`        | Preload index (puffin) files into cache on region open (default: true).<br/>When enabled, index files are loaded into the write cache during region initialization,<br/>which can improve query performance at the cost of longer startup times.                                                                                                                                                                                                                                                   |
| `index_cache_percent`                    | Integer | `20`          | Percentage of write cache capacity allocated for index (puffin) files (default: 20).<br/>The remaining capacity is used for data (parquet) files.<br/>Must be between 0 and 100 (exclusive). For example, with a 5GiB write cache and 20% allocation,<br/>1GiB is reserved for index files and 4GiB for data files.                                                                                                                                                                                |
| `enable_refill_cache_on_read`            | Bool    | `true`        | Enable refilling cache on read operations (default: true).<br/>When disabled, cache refilling on read won't happen.                                                                                                                                                                                                                                                                                                                                                                                |
| `manifest_cache_size`                    | String  | `256MB`       | Capacity for manifest cache (default: 256MB).                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `selector_result_cache_size`             | String  | Auto          | Cache size for time series selector (e.g. `last_value()`). Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 512MB.                                                                                                                                                                                                                                                                                                                 |
| `range_result_cache_size` | String | Auto | Cache for decoded flat range scans. Defaults to 1/16 of system memory, capped at 512 MiB. Set to `0` to disable. Loads and results held by readers also consume cache budgets. A scan that cannot reserve space bypasses the cache. |
| `prefilter_result_cache_size`            | String  | Auto          | Cache size for prefilter results. Setting it to 0 to disable the cache.<br/>If not set, it's default to 1/32 of OS memory with a max limitation of 128MB.                                                                                                                                                                                                                                                                                                                                           |
| `sst_write_buffer_size`                  | String  | `8MB`         | Buffer size for SST writing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `max_concurrent_scan_files` | Integer | `384` | Maximum number of SST files to scan concurrently. Applies when `scan_memory_limit` is disabled, and also to scans using enterprise extension sources. |
| `allow_stale_entries`                 | Bool    | `false`      | Whether to allow stale WAL entries during replay.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `scan_memory_limit` | String | `30%` | Memory limit shared by table scans across queries. Supports an absolute size (e.g., "2GB") or a percentage of available memory, respecting container memory limits. Set to 0 or "unlimited" to disable this limit. |
| `scan_memory_mode` | String | `basic` | `basic` counts the estimated memory needed to decode scan data. `extended` also counts the cumulative size of batches produced by a scan until it finishes. The same limit can reject more queries in `extended` mode. |
| `scan_memory_on_exhausted` | String | `fail` | Queries fail immediately when the scan-memory limit is reached. Legacy `wait` and `wait(<duration>)` values are accepted with a warning but behave as `fail`. |
| `min_compaction_interval`           | String  | `0m`         | Minimum time interval between two compactions. Set to "0m" (default) to allow compactions to run immediately without restriction.                                                                                                                                                                                                                                             |
| `schedule_compaction_after_edit`    | Bool    | `true`       | Whether to allow scheduling a compaction after a successful region edit.<br/>Setting this to `true` is a necessary but not sufficient condition for scheduling compaction after a region edit. Other constraints, such as `min_compaction_interval`, may still prevent compaction from being scheduled.<br/>Setting this to `false` guarantees that compaction will not be scheduled after a region edit. |
| `default_flat_format`                | Bool    | `true`       | Whether Regions without an explicit `sst_format` use flat SSTs. Flat SSTs use the bulk memtable.                                                                                                                                                                                                                                                                      |
| `experimental_compaction_output_parallelism` | Integer | `1` | Parallelism per compaction output, applied separately to input decoding and SST column encoding. Values below `2` disable parallel processing. |
| `experimental_metadata_aggr` | Bool | `true` | Eligible scalar `COUNT` queries on Mito and Metric Engine tables can use SST metadata when filters cover a whole file and the engine can prove the row count. Other data is scanned. Set to `false` to disable this optimization. |
| `scan_parallelism`                       | Integer | `0`           | (Deprecated, use `max_concurrent_scan_files` instead) Legacy option for scan parallelism.                                                                                                                                                                                                                                                                                                              |
| `index`                                  | --      | --            | The options for index in Mito engine.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `index.build_mode` | String | `sync` | When to build indexes for new SST files.<br/>- `sync`: Build indexes while writing SST files during flush and compaction.<br/>- `async`: Build indexes in the background after the SST files are written. Queries read these files without indexes until the build finishes. |
| `index.aux_path`                         | String  | `""`          | Auxiliary directory path for the index in the filesystem. This path is used to store intermediate files for creating the index and staging files for searching the index. It defaults to `{data_home}/index_intermediate`. The default name for this directory is `index_intermediate` for backward compatibility. This path contains two subdirectories: `__intm` for storing intermediate files used during index creation, and `staging` for storing staging files used during index searching. |
| `index.staging_size`                     | String  | `2GB`         | The maximum capacity of the staging directory.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `index.staging_ttl`                      | String  | `7d`          | TTL for staging directory. Defaults to 7 days. Setting to "0s" disables TTL.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `index.metadata_cache_size`              | String  | `64MiB`       | Cache size for index metadata.<br/>If not set, it's default to 1/32 of OS memory with a max limitation of 64MiB.                                                                                                                                                                                                                                                                                                                                                                                   |
| `index.content_cache_size`               | String  | `128MiB`      | Cache size for index content.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 128MiB.                                                                                                                                                                                                                                                                                                                                                                                   |
| `index.content_cache_page_size`          | String  | `64KiB`       | Page size for index content cache.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `index.result_cache_size`                | String  | `128MiB`     | Cache size for index query results.<br/>If not set, it's default to 1/16 of OS memory with a max limitation of 128MiB.                                                                                                                                                                                                                                                                                                                                                                                |
| `inverted_index`                         | --      | --            | The options for inverted index in Mito engine.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `inverted_index.create_on_flush`         | String  | `auto`        | Whether to create the index on flush.<br/>- `auto`: automatically<br/>- `disable`: never                                                                                                                                                                                                                                                                                                                                                                                                           |
| `inverted_index.create_on_compaction`    | String  | `auto`        | Whether to create the index on compaction.<br/>- `auto`: automatically<br/>- `disable`: never                                                                                                                                                                                                                                                                                                                                                                                                      |
| `inverted_index.apply_on_query`          | String  | `auto`        | Whether to apply the index on query<br/>- `auto`: automatically<br/>- `disable`: never                                                                                                                                                                                                                                                                                                                                                                                                             |
| `inverted_index.mem_threshold_on_create` | String  | `auto`        | Memory threshold for performing an external sort during index creation.<br/>- `auto`: 1/16 of the system memory<br/>- `unlimited`: disable external sorting, forcing all sorting operations to happen in memory<br/>- A fixed size, such as `64MB` |
| `inverted_index.intermediate_path`       | String  | `""`          | File system path to store intermediate files for external sorting (default `{data_home}/index_intermediate`).                                                                                                                                                                                                                                                                                                                                                                                      |

The default `auto_flush_interval` is 10 minutes. An explicit value in the Mito engine configuration overrides this default; a per-table `auto_flush_interval` overrides the engine setting.

The `metric` engine is optimized for handling metrics data with a large number of small tables.

:::note
Starting from v1.2, sparse primary key encoding is always enabled for the metric engine and cannot be disabled. It encodes only non-null primary key columns, improving write and query performance. Any `sparse_primary_key_encoding` setting in your configuration file is accepted but has no effect.

An encoded sparse key is limited to 16 MiB. New keys omit the first label that would exceed the limit and all remaining labels. See [the upgrade guidance](./upgrade.md#check-partition-rules-and-sparse-keys) before writing large label sets.
:::

#### Scan memory accounting

The default limit is 30% of available memory, respecting the container limit. With any nonzero limit, 15% of the budget is reserved for reading ahead Parquet row groups and 85% is available for required scan work.

Use `scan_memory_limit` to control memory consumed by concurrent table scans.
It is separate from `query.memory_pool_size`; neither setting limits total
process memory. If queries fail because of memory limits, review both settings
and the number of concurrent queries.

`greptime_mito_scan_memory_usage_bytes` reports memory counted by the selected
scan mode plus memory reserved for read-ahead. Review its alert thresholds when
changing modes or upgrading. See the
[scan-memory upgrade guidance](/user-guide/deployments-administration/upgrade.md#scan-memory-accounting-changes)
for changes that affect existing configurations.

`greptime_mito_scan_max_concurrent_files` is a Prometheus histogram (labeled by
`type="query"` or `type="compaction"`) that records the planned maximum number
of concurrent files per region scan evaluation or compaction reader, rather than
the live count of currently open files:

- `type="query"`: recorded when evaluating scan limits for sequential and series
  region scans. It counts planned concurrent sources (including memtable
  sources) for that region scan evaluation, including scans rejected by
  `max_concurrent_scan_files` and scans covered by `scan_memory_limit`. A single
  SQL query can produce multiple region scan evaluations.
- `type="compaction"`: recorded when building a compaction reader. It counts all
  input SST files merged by that reader.

The official Grafana dashboards display p95, p99, and average values for this
metric in the **Scan Max Concurrent Files per Instance** panel. The p95 and p99
series are histogram estimates, not exact per-query maxima. If many
`type="query"` evaluations exceed 100 concurrent files, check
[`INFORMATION_SCHEMA.SSTS_MANIFEST`](/reference/sql/information-schema/ssts-manifest.md)
for excessive small SST files and see
[Queries fail with `Too many files to read concurrently`](/faq-and-others/faq.md#queries-fail-with-too-many-files-to-read-concurrently-what-should-i-do)
for diagnosis and compaction steps.

### Specify meta client

The `meta_client` options are valid in `datanode` and `frontend` mode, which specify the Metasrv client information.

```toml
metasrv_addrs = ["127.0.0.1:3002"]
timeout = "3s"
connect_timeout = "1s"
ddl_timeout = "10s"
tcp_nodelay = true
```

The `meta_client` configures the Metasrv client, including:

- `metasrv_addrs`: The Metasrv address list.
- `timeout`: operation timeout, `3s` by default.
- `connect_timeout`, connect server timeout, `1s` by default.
- `ddl_timeout`, DDL execution timeout, `10s` by default.
- `tcp_nodelay`, `TCP_NODELAY` option for accepted connections, true by default.

### Heartbeat configuration

In distributed mode, heartbeat intervals are controlled by Metasrv using the `heartbeat_interval` option.

```toml
# Metasrv-only option
heartbeat_interval = "3s"

# Top-level option for reporting selected env vars in heartbeat extensions
heartbeat_env_vars = ["AZ", "REGION"]
```

| Key                     | Type   | Default | Description                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heartbeat_interval`    | String | `3s`    | Metasrv base heartbeat interval. The frontend heartbeat interval is 6 times this value, and the datanode/flownode heartbeat interval is equal to this value. Heartbeat intervals are negotiated from Metasrv during handshake; local node configs do not override this.                                                                                                                    |
| `heartbeat_env_vars`    | Array  | `[]`    | A top-level option. Lists the environment variable keys to read at startup and report to Metasrv through heartbeat messages. The values are sent as heartbeat extensions and stored in Metasrv's node information. For example, `heartbeat_env_vars = ["AZ", "REGION"]` collects the `AZ` and `REGION` environment variables. **Do not include sensitive variables** (e.g., secrets or credentials), as their values will be transmitted to and stored in Metasrv. |

### Default time zone configuration

The `default_timezone` option is applicable in both `frontend` and `standalone` modes, with a default value of `UTC`.
It specifies the default client timezone for interactions with GreptimeDB.
If the time zone is [specified in the clients](/user-guide/timezone.md#specify-time-zone-in-clients), this option will be overridden for that client session.

```toml
default_timezone = "UTC"
```

The `default_timezone` value can be any named time zone, such as `Europe/Berlin` or `Asia/Shanghai`.
For information on how the client time zone affects data ingestion and querying,
refer to the [Time Zone](/user-guide/timezone.md#impact-of-time-zone-on-sql-statements) guide.

### Metasrv-only configuration

The top-level `user_provider` controls access to the Metasrv admin API. By default `/admin/*` allows anonymous access. Restrict access to the HTTP listener. If a provider is configured, all admin requests, including `GET /admin/health`, require authentication and admin permission. The static and watched-file providers allow users with default, `rw` or `wo` permissions and deny `ro`. Use [HTTP TLS](#http-tls) to protect credentials.

The `datanode.client` options configure outbound gRPC connections from Metasrv to Datanodes.
The client message size limits are independent of the `[grpc]` server message size limits.

```toml
# The working home directory.
data_home = "./greptimedb_data"
# Store server address default to etcd store.
# For postgres store, the format is:
# "password=password dbname=postgres user=postgres host=localhost port=5432"
# For mysql store, the format is:
# "mysql://user:password@ip:port/dbname"
# For etcd store, the format is:
# "127.0.0.1:2379"
store_addrs = ["127.0.0.1:2379"]
# If it's not empty, the metasrv will store all data with this key prefix.
store_key_prefix = ""
# The datastore for meta server.
# Available values:
# - `etcd_store` (default value)
# - `memory_store`
# - `postgres_store`
# - `mysql_store`
backend = "etcd_store"
# Table name in RDS to store metadata. Effect when using a RDS kvbackend.
# **Only used when backend is RDS kvbackend.**
meta_table_name = "greptime_metakv"
# Optional PostgreSQL schema for metadata table and election table name qualification.
# When PostgreSQL public schema is not writable (e.g., PostgreSQL 15+ with restricted public),
# set this to a writable schema. GreptimeDB will use `meta_schema_name`.`meta_table_name`.
# **Only used when backend is `postgres_store`.**
meta_schema_name = "greptime_schema"
# Automatically create PostgreSQL schema if it doesn't exist.
# **Only used when backend is `postgres_store`.**
auto_create_schema = true
# Advisory lock id in PostgreSQL for election. Effect when using PostgreSQL as kvbackend
# Only used when backend is `postgres_store`.
meta_election_lock_id = 1
# Datanode selector type.
# - `round_robin` (default value)
# - `lease_based`
# - `load_based`
# For details, please see "https://docs.greptime.com/contributor-guide/metasrv/selector".
selector = "round_robin"
# Whether to enable region failover.
# This feature is only available on GreptimeDB running on cluster mode and:
# - Using Remote WAL, the object store WAL (Enterprise, preview), or Local WAL with `allow_region_failover_on_local_wal` set to `true`
# - Using shared storage (e.g., S3)
enable_region_failover = false
## The delay before starting region failure detection.
## This delay helps prevent Metasrv from triggering unnecessary region failovers before all Datanodes are fully started.
## Especially useful when the cluster is not deployed with GreptimeDB Operator and maintenance mode is not enabled.
region_failure_detector_initialization_delay = "10m"
# Whether to allow region failover on local WAL.
# **This option is not recommended to be set to true,
# because it may lead to data loss during failover.**
allow_region_failover_on_local_wal = false

## Max allowed idle time before removing node info from metasrv memory.
node_max_idle_time = "24hours"

# Base heartbeat interval for calculating distributed time constants.
# Heartbeat intervals are negotiated from metasrv during handshake; local node configs do not override this.
# heartbeat_interval = "3s"
# Whether to enable GreptimeDB telemetry. Enabled by default.
# enable_telemetry = true

# TLS configuration for kv store backend (applicable for etcd, PostgreSQL, and MySQL backends).
# If TLS is configured here and in `store_addrs`, this section overrides `store_addrs` TLS settings.
[backend_tls]
mode = "prefer"
cert_path = ""
key_path = ""
ca_cert_path = ""

## The backend client options.
## Currently, only applicable when using etcd as the metadata store.
[backend_client]
## The keep alive timeout for backend client.
keep_alive_timeout = "3s"
## The keep alive interval for backend client.
keep_alive_interval = "10s"
## The connect timeout for backend client.
connect_timeout = "3s"

## Connection pool options for the MySQL metadata backend.
## Metasrv opens one pool for metadata and one for leader election, and both use these options,
## so Metasrv holds up to twice `max_connections`.
## If `backend` is not `mysql_store`, Metasrv fails to start.
# [mysql_pool]
## The maximum number of connections in each pool. Must be between 1 and 65535.
# max_connections = 10
## The minimum number of connections each pool keeps open.
## It must not exceed `max_connections`.
# min_connections = 0
## The maximum time to wait for a connection from the pool.
## Must be greater than `0s`; Metasrv fails to start when it is `0s`.
# acquire_timeout = "30s"
## The maximum time an idle connection stays in the pool before it is closed.
## Set to `0s` to keep idle connections until `max_lifetime` retires them.
# idle_timeout = "10m"
## The maximum lifetime of a connection. An expired connection is closed when it returns to the pool.
## Set to `0s` to keep connections until `idle_timeout` closes them.
# max_lifetime = "30m"
## Whether to ping a connection before the pool hands it out.
# test_before_acquire = true

## Connection pool options for the PostgreSQL metadata backend.
## Metasrv opens one pool for metadata and one for leader election, and both use these options,
## so Metasrv holds up to twice `max_size`.
## If `backend` is not `postgres_store`, Metasrv fails to start.
# [postgres_pool]
## The maximum number of connections in each pool. Must be between 1 and 65535.
## Defaults to the number of physical CPU cores × 4.
# max_size = 16
## The maximum time to wait for a connection to become available.
## `recycle_timeout` bounds checking a connection before the pool hands it out, and `create_timeout` bounds creating a new one.
## Set to `0s` for no timeout.
# wait_timeout = "0s"
## The maximum time to create a new connection.
## Set to `0s` for no timeout.
# create_timeout = "0s"
## The maximum time to check a connection before the pool hands it out.
## Set to `0s` for no timeout.
# recycle_timeout = "0s"

## The gRPC server options.
[grpc]
bind_addr = "127.0.0.1:3002"
server_addr = "127.0.0.1:3002"
runtime_size = 8
## The maximum receive message size for gRPC server.
max_recv_message_size = "512MB"
## The maximum send message size for gRPC server.
max_send_message_size = "512MB"
## The server side HTTP/2 keep-alive interval
http2_keep_alive_interval = "10s"
## The server side HTTP/2 keep-alive timeout.
http2_keep_alive_timeout = "3s"

## The HTTP server options.
[http]
addr = "127.0.0.1:4000"
timeout = "0s"
body_limit = "64MB"
## Enable the dedicated public HTTP API server (serves /v1 and /dashboard only).
enable_api_server = false
api_server_addr = "127.0.0.1:4006"

## Procedure storage options.
[procedure]

## Procedure max retry time.
max_retry_times = 12

## Initial retry delay of procedures, increases exponentially
retry_delay = "500ms"

## Auto split large values.
max_metadata_value_size = "1500KiB"

## Max running procedures.
## The maximum number of procedures that can be running at the same time.
## If the number of running procedures exceeds this limit, the procedure will be rejected.
max_running_procedures = 128

# Failure detectors options.
# GreptimeDB uses the Phi Accrual Failure Detector algorithm to detect datanode failures.
[failure_detector]

## Maximum acceptable φ before the peer is treated as failed.
## Lower values react faster but yield more false positives.
threshold = 8.0

## The minimum standard deviation of the heartbeat intervals.
## So tiny variations don't make φ explode. Prevents hypersensitivity when heartbeat intervals barely vary.
min_std_deviation = "100ms"

## The acceptable pause duration between heartbeats.
## Additional extra grace period to the learned mean interval before φ rises, absorbing temporary network hiccups or GC pauses.
acceptable_heartbeat_pause = "10000ms"

## Datanode options.
[datanode]

## Datanode client options.
[datanode.client]

## Operation timeout.
timeout = "10s"

## Connect server timeout. Defaults to `1s`; this example sets it to `10s`.
connect_timeout = "10s"

## `TCP_NODELAY` option for accepted connections.
tcp_nodelay = true

## The maximum receive message size for the gRPC client.
max_recv_message_size = "512MB"

## The maximum send message size for the gRPC client.
max_send_message_size = "512MB"

[wal]
# Available wal providers:
# - `raft_engine` (default): metasrv has no raft-engine wal config.
# - `kafka`: metasrv **have to be** configured with kafka wal config when using kafka wal provider in datanode.
# - `experimental_object_store` (GreptimeDB Enterprise only, preview): set the same `provider` and `prefix` as in datanode.
provider = "raft_engine"

# Kafka wal config.

## The broker endpoints of the Kafka cluster.
broker_endpoints = ["127.0.0.1:9092"]

## Automatically create topics for WAL.
## Set to `true` to automatically create topics for WAL.
## Otherwise, use topics named `topic_name_prefix_[0..num_topics)`
auto_create_topics = true

## Number of topics.
num_topics = 64

## Topic selector type.
## Available selector types:
## - `round_robin` (default)
selector_type = "round_robin"

## A Kafka topic is constructed by concatenating `topic_name_prefix` and `topic_id`.
topic_name_prefix = "greptimedb_wal_topic"

## Expected number of replicas of each partition.
replication_factor = 1

## Above which a topic creation operation will be cancelled.
create_topic_timeout = "30s"

## The connect timeout for kafka client.
## **It's only used when the provider is `kafka`**.
connect_timeout = "3s"

## The total timeout for a Kafka request, covering sending the request and waiting for the response.
## **It's only used when the provider is `kafka`**.
timeout = "5s"

# The Kafka SASL configuration.
# **It's only used when the provider is `kafka`**.
# Available SASL mechanisms:
# - `PLAIN`
# - `SCRAM-SHA-256`
# - `SCRAM-SHA-512`
# [wal.sasl]
# type = "SCRAM-SHA-512"
# username = "user_kafka"
# password = "secret"

# The Kafka TLS configuration.
# **It's only used when the provider is `kafka`**.
# [wal.tls]
# server_ca_cert_path = "/path/to/server_cert"
# client_cert_path = "/path/to/client_cert"
# client_key_path = "/path/to/key"

```

| Key                                           | Type    | Default                      | Descriptions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------- | ------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data_home`                                   | String  | `./greptimedb_data`          | The working home directory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `bind_addr`                                   | String  | Unset | Deprecated. Use `grpc.bind_addr` instead. If set, it overrides `grpc.bind_addr`. |
| `server_addr`                                 | String  | Unset | Deprecated. Use `grpc.server_addr` instead. If set, it overrides `grpc.server_addr`. |
| `store_addrs`                                 | Array   | `["127.0.0.1:2379"]`         | Store server address. Configure the address based on your backend type, for example:<br/>- Use `127.0.0.1:2379` to connect to etcd<br/>- Use `"password=password dbname=postgres user=postgres host=localhost port=5432"` to connect to postgres<br/>- Use `"mysql://user:password@ip:port/dbname"` to connect to mysql                                                                                                                                                                                                                                                                                               |
| `selector`                                    | String  | `round_robin`                | Datanode selector type.<br/>- `round_robin` (default value)<br/>- `lease_based`<br/>- `load_based`<br/>For details, see [Selector](/contributor-guide/metasrv/selector.md)                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `enable_region_failover`                      | Bool    | `false`                      | Whether to enable region failover.<br/>This feature is only available on GreptimeDB running on cluster mode and:<br/>- Using Remote WAL, the object store WAL (Enterprise, preview), or Local WAL with `allow_region_failover_on_local_wal` set to `true`<br/>- Using shared storage (e.g., S3).                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `region_failure_detector_initialization_delay` | String  | `10m`                        | The delay before starting region failure detection. This delay helps prevent Metasrv from triggering unnecessary region failovers before all Datanodes are fully started. Especially useful when the cluster is not deployed with GreptimeDB Operator and maintenance mode is not enabled. |
| `allow_region_failover_on_local_wal`          | Bool    | `false`                      | Whether to allow region failover on local WAL.<br/>**This option is not recommended to be set to true, because it may lead to data loss during failover.**                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `node_max_idle_time` | String | `24hours` | Idle time before a node registration becomes eligible for cleanup. For Datanodes, the shorter of this duration and five Datanode leases applies. |
| `backend_tls`                                 | --      | --                           | TLS configuration for kv store backend. Applicable for etcd, PostgreSQL, and MySQL backends. If TLS is configured here and in `store_addrs`, this section overrides `store_addrs` TLS settings. |
| `backend_tls.mode`                            | String  | `prefer`                     | TLS mode for the kv store backend. Options are `disable`, `prefer`, `require`, `verify_ca`, and `verify_full`. |
| `backend_tls.cert_path`                       | String  | --                           | File path for the client TLS certificate. |
| `backend_tls.key_path`                        | String  | --                           | File path for the client TLS private key. |
| `backend_tls.ca_cert_path`                    | String  | --                           | File path for the trusted CA certificate. |
| `backend_client`                              | --      | --                           | The backend client options.<br/>Currently, only applicable when using etcd as the metadata store.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `backend_client.keep_alive_timeout`           | String  | `3s`                         | The keep alive timeout for backend client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `backend_client.keep_alive_interval`          | String  | `10s`                        | The keep alive interval for backend client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `backend_client.connect_timeout`              | String  | `3s`                         | The connect timeout for backend client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `mysql_pool`                                  | --      | --                           | Connection pool options for the MySQL metadata backend.<br/>Metasrv opens one pool for metadata and one for leader election, and both use these options, so Metasrv holds up to twice `max_connections`.<br/>If `backend` is not `mysql_store`, Metasrv fails to start. |
| `mysql_pool.max_connections`                  | Integer | `10`                         | The maximum number of connections in each pool. Must be between 1 and 65535.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `mysql_pool.min_connections`                  | Integer | `0`                          | The minimum number of connections each pool keeps open.<br/>It must not exceed `max_connections`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `mysql_pool.acquire_timeout`                  | String  | `30s`                        | The maximum time to wait for a connection from the pool.<br/>Must be greater than `0s`; Metasrv fails to start when it is `0s`.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `mysql_pool.idle_timeout`                     | String  | `10m`                        | The maximum time an idle connection stays in the pool before it is closed.<br/>Set to `0s` to keep idle connections until `max_lifetime` retires them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `mysql_pool.max_lifetime`                     | String  | `30m`                        | The maximum lifetime of a connection. An expired connection is closed when it returns to the pool.<br/>Set to `0s` to keep connections until `idle_timeout` closes them.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `mysql_pool.test_before_acquire`              | Bool    | `true`                       | Whether to ping a connection before the pool hands it out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `postgres_pool`                               | --      | --                           | Connection pool options for the PostgreSQL metadata backend.<br/>Metasrv opens one pool for metadata and one for leader election, and both use these options, so Metasrv holds up to twice `max_size`.<br/>If `backend` is not `postgres_store`, Metasrv fails to start. |
| `postgres_pool.max_size`                      | Integer | Auto                         | The maximum number of connections in each pool. Must be between 1 and 65535.<br/>Defaults to the number of physical CPU cores × 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `postgres_pool.wait_timeout`                  | String  | `0s`                         | The maximum time to wait for a connection to become available.<br/>`recycle_timeout` bounds checking a connection before the pool hands it out, and `create_timeout` bounds creating a new one.<br/>Set to `0s` for no timeout.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `postgres_pool.create_timeout`                | String  | `0s`                         | The maximum time to create a new connection.<br/>Set to `0s` for no timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `postgres_pool.recycle_timeout`               | String  | `0s`                         | The maximum time to check a connection before the pool hands it out.<br/>Set to `0s` for no timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc`                                        | --      | --                           | The gRPC server options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `grpc.bind_addr`                              | String  | `127.0.0.1:3002`             | The address to bind the gRPC server.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc.server_addr`                            | String  | Unset | The communication server address for frontend and datanode to connect to metasrv. The `--grpc-server-addr` command-line option takes precedence, followed by the deprecated `server_addr`. If none is set, the server uses the IP address of the first network interface on the host, with the port of `grpc.bind_addr`. |
| `grpc.runtime_size`                           | Integer | `8`                          | The number of server worker threads. |
| `grpc.max_recv_message_size`                  | String  | `512MB`                      | The maximum receive message size for the gRPC server. |
| `grpc.max_send_message_size`                  | String  | `512MB`                      | The maximum send message size for the gRPC server.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc.http2_keep_alive_interval`              | String  | `10s`                        | The server side HTTP/2 keep-alive interval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `grpc.http2_keep_alive_timeout`               | String  | `3s`                         | The server side HTTP/2 keep-alive timeout. |
| `http`                                        | --      | --                           | HTTP server options. |
| `http.addr`                                   | String  | `127.0.0.1:4000`             | HTTP server address. |
| `http.timeout`                                | String  | `0s`                         | HTTP request timeout. Set to `0s` to disable timeout. |
| `http.body_limit`                             | String  | `64MB`                       | HTTP max body size.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `http.enable_api_server`                      | Bool    | `false`                      | Whether to start the dedicated public HTTP API server. When enabled, a separate server is started at `api_server_addr` that serves only `/v1` APIs and `/dashboard`. The main HTTP server is kept for internal use. |
| `http.api_server_addr`                        | String  | `127.0.0.1:4006`             | The address to bind the dedicated public HTTP API server. Only takes effect when `enable_api_server` is `true`. |
| `backend`                                     | String  | `etcd_store`                 | The datastore for metasrv.<br/>- `etcd_store` (default)<br/>- `memory_store` (In memory metadata storage - only used for testing.)<br/>- `postgres_store`<br/>- `mysql_store`                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `meta_table_name`                             | String  | `greptime_metakv`            | Table name in RDS to store metadata. Effect when using a RDS kvbackend.<br/>**Only used when backend is RDS kvbackend.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `meta_schema_name`                            | String  | --                           | Optional PostgreSQL schema for metadata table and election table name qualification. When PostgreSQL public schema is not writable (e.g., PostgreSQL 15+ with restricted public), set this to a writable schema. GreptimeDB will use `meta_schema_name.meta_table_name`.<br/>**Only used when backend is `postgres_store`.**                                                                                                                                                                                                                                                                                           |
| `auto_create_schema`                          | Bool    | `true`                       | Automatically create PostgreSQL schema if it doesn't exist. When enabled, the system will execute `CREATE SCHEMA IF NOT EXISTS <schema_name>` before creating metadata tables. This is useful in production environments where manual schema creation may be restricted. Note: The PostgreSQL user must have CREATE SCHEMA permission for this to work.<br/>**Only used when backend is `postgres_store`.**                                                                                                                                                                                                           |
| `meta_election_lock_id`                       | Integer | `1`                          | Advisory lock id in PostgreSQL for election. Effect when using PostgreSQL as kvbackend<br/>**Only used when backend is `postgres_store`.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `procedure`                                   | --      | --                           | Procedure storage options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `procedure.max_retry_times`                   | Integer | `12`                         | Procedure max retry time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `procedure.retry_delay`                       | String  | `500ms`                      | Initial retry delay of procedures, increases exponentially. |
| `procedure.max_metadata_value_size`           | String  | `1500KiB`                    | Maximum size of a procedure metadata value before it is split into multiple backend entries.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `procedure.max_running_procedures`            | Integer | `128`                        | The maximum number of procedures that can be running at the same time. If the number of running procedures exceeds this limit, the procedure will be rejected.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `failure_detector`                            | --      | --                           | --                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `failure_detector.threshold`                  | Float   | `8.0`                        | Maximum acceptable φ before the peer is treated as failed.<br/>Lower values react faster but yield more false positives.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `failure_detector.min_std_deviation`          | String  | `100ms`                      | The minimum standard deviation of the heartbeat intervals.<br/>So tiny variations don't make φ explode. Prevents hypersensitivity when heartbeat intervals barely vary.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `failure_detector.acceptable_heartbeat_pause` | String  | `10000ms`                    | The acceptable pause duration between heartbeats.<br/>Additional extra grace period to the learned mean interval before φ rises, absorbing temporary network hiccups or GC pauses.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `datanode`                                    | --      | --                           | Datanode options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `datanode.client`                             | --      | --                           | Datanode client options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `datanode.client.timeout`                     | String  | `10s`                        | Operation timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `datanode.client.connect_timeout`             | String  | `1s`                         | Connect server timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `datanode.client.tcp_nodelay`                 | Bool    | `true`                       | `TCP_NODELAY` option for accepted connections.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `datanode.client.max_recv_message_size`       | String  | `512MB`                      | The maximum receive message size for the gRPC client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `datanode.client.max_send_message_size`       | String  | `512MB`                      | The maximum send message size for the gRPC client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal`                                         | --      | --                           | --                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.provider`                                | String  | `raft_engine`                | --                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.broker_endpoints`                        | Array   | --                           | The broker endpoints of the Kafka cluster.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `wal.auto_prune_interval`                     | String  | `30m`                        | Interval of automatically WAL pruning.<br/>Set to `0s` to disable automatically WAL pruning which delete unused remote WAL entries periodically.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wal.auto_prune_logical_delete`               | Bool    | `false`                      | Whether automatic WAL pruning only updates metadata and skips Kafka `DeleteRecords`. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-configuration). |
| `wal.flush_trigger_size`                      | String  | `512MB`                      | Estimated WAL size of a region above which Metasrv triggers a flush of the region. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-configuration). |
| `wal.checkpoint_trigger_size`                 | String  | `128MB`                      | Estimated WAL size of a region above which Metasrv triggers a checkpoint of the region. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-configuration). |
| `wal.auto_prune_parallelism`                  | Integer | `10`                         | Concurrent task limit for automatically WAL pruning. Each task is responsible for WAL pruning for a kafka topic.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wal.num_topics`                              | Integer | `64`                         | Number of topics.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `wal.selector_type`                           | String  | `round_robin`                | Topic selector type.<br/>Available selector types:<br/>- `round_robin` (default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wal.topic_name_prefix`                       | String  | `greptimedb_wal_topic`       | A Kafka topic is constructed by concatenating `topic_name_prefix` and `topic_id`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `wal.replication_factor`                      | Integer | `1`                          | Expected number of replicas of each partition.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `wal.create_topic_timeout`                    | String  | `30s`                        | Above which a topic creation operation will be cancelled.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `wal.connect_timeout`                         | String  | `3s`                         | The connect timeout for kafka client.<br/>**It's only used when the provider is `kafka`**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `wal.timeout`                                 | String  | `5s`                         | The total timeout for a Kafka request, covering sending the request and waiting for the response.<br/>**It's only used when the provider is `kafka`**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `wal.sasl`                                    | String  | --                           | The Kafka SASL configuration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `wal.sasl.type`                               | String  | --                           | The SASL mechanisms, available values: `PLAIN`, `SCRAM-SHA-256`, `SCRAM-SHA-512`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `wal.sasl.username`                           | String  | --                           | The SASL username.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.sasl.password`                           | String  | --                           | The SASL password.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.tls`                                     | String  | --                           | The Kafka TLS configuration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `wal.tls.server_ca_cert_path`                 | String  | --                           | The path of trusted server ca certs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `wal.tls.client_cert_path`                    | String  | --                           | The path of client cert (Used for enable mTLS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `wal.tls.client_key_path`                     | String  | --                           | The path of client key (Used for enable mTLS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### Datanode-only configuration

```toml
node_id = 42
[grpc]
bind_addr = "127.0.0.1:3001"
server_addr = "127.0.0.1:3001"
runtime_size = 8

[runtime]
query_rt_size = 7
ingest_rt_size = 8
```

| Key               | Type    | Description                                                                                                                                                                                                                                                                     |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| node_id           | Integer | The datanode identifier, should be unique.                                                                                                                                                                                                                                      |
| grpc.bind_addr    | String  | The address to bind the gRPC server, `127.0.0.1:3001` by default.                                                                                                                                                                                                             |
| grpc.server_addr  | String  | The address advertised to the metasrv, and used for connections from outside the host. If left empty or unset, the server will automatically use the IP address of the first network interface on the host, with the same port number as the one specified in `grpc.bind_addr`. |
| grpc.runtime_size | Integer | The number of gRPC server worker threads, 8 by default.                                                                                                                                                                                                                         |
| runtime.query_rt_size | Integer | The number of threads to execute datanode query operations. Defaults to `max(num_cpus - 1, 2)`. |
| runtime.ingest_rt_size | Integer | The number of threads to execute datanode ingestion operations. Defaults to `max(num_cpus, 2)`. |

For the common runtime options shared by all components, see [Runtime options](#runtime-options).

### Frontend-only configuration

The `datanode.client` options configure outbound gRPC connections from Frontend to Datanodes.
The client message size limits are independent of the `[grpc]` server message size limits.

The `write_retry` options configure the retry count and backoff for writes from Frontend to Datanodes.

```toml
[datanode]
[datanode.client]
connect_timeout = "1s"
tcp_nodelay = true
max_recv_message_size = "512MB"
max_send_message_size = "512MB"

[write_retry]
max_retries = 3
initial_backoff = "1500ms"
max_backoff = "10s"
backoff_multiplier = 2.0
```

| Key                                             | Type   | Default | Description                                            |
| ----------------------------------------------- | ------ | ------- | ------------------------------------------------------ |
| `datanode`                                      | --     | --      | Datanode options.                                      |
| `datanode.client`                               | --     | --      | Datanode client options.                               |
| `datanode.client.connect_timeout`               | String | `1s`    | Connect server timeout.                                |
| `datanode.client.tcp_nodelay`                   | Bool   | `true`  | `TCP_NODELAY` option for accepted connections.         |
| `datanode.client.max_recv_message_size`         | String | `512MB` | The maximum receive message size for the gRPC client.  |
| `datanode.client.max_send_message_size`         | String | `512MB` | The maximum send message size for the gRPC client.     |
| `write_retry` | -- | -- | Distributed write retry options. |
| `write_retry.max_retries` | Integer | `3` | Maximum retries after the initial write attempt. Set to `0` to disable retries. |
| `write_retry.initial_backoff` | String | `1500ms` | Initial backoff before jitter. Use a duration greater than `0s`. |
| `write_retry.max_backoff` | String | `10s` | Maximum backoff before jitter. Use a duration greater than or equal to `initial_backoff`. |
| `write_retry.backoff_multiplier` | Float | `2.0` | Backoff multiplier after each retry. Use a finite value greater than or equal to `1`. |

For retryable errors, the base delay grows by `backoff_multiplier` up to `max_backoff`. Random jitter is added to each delay.

These options apply to distributed Frontends, not standalone deployments.
When regions move or partition rules change, the Frontend refreshes routes before retrying the affected writes.
If a Datanode reports a partial failure, the Frontend retries only the failed entries and does not replay the acknowledged ones.
When a whole RPC fails, the write may have been applied even though the Frontend received an error.
Retries therefore do not provide exactly-once ingestion, and a retried write can produce duplicate rows in append-only tables.
