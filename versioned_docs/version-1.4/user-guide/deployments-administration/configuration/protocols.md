---
keywords: [HTTP, gRPC, MySQL, PostgreSQL, InfluxDB, OTLP, Prometheus Remote Write, TLS, CORS, configuration]
description: Listener addresses, protocol switches, TLS, CORS, and exemplar storage options for GreptimeDB frontend and standalone.
---

# Protocol Options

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
HTTP and gRPC are always enabled.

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
are enabled. See [Query Delta Exponential Histograms](/user-guide/ingest-data/for-observability/opentelemetry-metrics.md#query-delta-exponential-histograms)
for raw delta query semantics.

`prom_store.store_exemplars` controls exemplar storage for Prometheus Remote Write
v1 and v2. `otlp.store_exemplars` independently controls exemplar storage for
OTLP metrics. Storing exemplars requires
`prom_store.with_metric_engine = true` and a logical metric table for the source
metric. When storage is disabled for a protocol, GreptimeDB skips new exemplars
and ingests metric points as usual. Previously stored exemplars remain queryable
at `/v1/prometheus/api/v1/query_exemplars`.

Exemplars are stored in a table named after the physical table with the suffix
`_metrics_exemplar`, such as `greptime_physical_table_metrics_exemplar`. Changing the
TTL of the physical table does not change the TTL of this table.

The following table describes the options in detail:

| Option     | Key                  | Type    | Description                                                                                                                                                                                                                                                                                                                                                                                |
| ---------- | -------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| http       |                      |         | HTTP server options                                                                                                                                                                                                                                                                                                                                                                        |
|            | addr                 | String  | Server address, "127.0.0.1:4000" by default                                                                                                                                                                                                                                                                                                                                                |
|            | timeout              | String  | HTTP request timeout. Set to `0s` to disable timeout (default: "0s"). See [Server-side write batching](/user-guide/deployments-administration/configuration.md#server-side-write-batching) for its behavior when batching is enabled. |
|            | body_limit           | String  | HTTP max body size, "64MB" by default                                                                                                                                                                                                                                                                                                                                                      |
|            | enable_cors          | Boolean | Whether to enable HTTP CORS support, true by default. |
|            | cors_allowed_origins | Array   | Customized allowed origins for HTTP CORS. |
|            | enable_api_server    | Boolean | Whether to start the dedicated public HTTP API server. This server serves only the `/v1` APIs and `/dashboard`. Configure authentication and TLS before you expose it to end users. See [HTTP endpoints](/reference/http-endpoints.md). The main HTTP server (`addr`) is intended for internal use. Disabled by default; set to `true` to enable. |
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

## HTTP TLS

All components can serve HTTPS. Configure each component separately. The `--tls-*` command-line flags do not configure HTTP.

```toml
[http.tls]
mode = "require"
cert_path = "/path/to/server.crt"
key_path = "/path/to/server.key"
```

`disable` (default) and `prefer` serve plain HTTP. `require`, `verify_ca` and `verify_full` serve HTTPS only. These settings cover both `http.addr` and the optional `http.api_server_addr`. Update health checks and metrics scrapers to use HTTPS on the main listener. HTTP does not verify client certificates or reload certificates automatically. Restart the component after replacing its certificate or key.
