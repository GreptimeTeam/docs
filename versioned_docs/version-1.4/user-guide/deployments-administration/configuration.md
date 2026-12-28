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

For configurations listed only under [Options](#options),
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

Listener addresses, protocol switches, TLS, CORS, and exemplar storage. See [Protocol Options](/user-guide/deployments-administration/configuration/protocols.md).

- <AnchorAlias id="http-tls" />[HTTP TLS](/user-guide/deployments-administration/configuration/protocols.md#http-tls)

### Server-side write batching

You can configure write batching in the standalone or frontend configuration file. The following example enables batching for InfluxDB writes to ordinary tables:

```toml
[pending_rows_batcher]
protocols = ["influxdb"]
pending_rows_flush_interval = "500ms"
```

See [Server-side write batching](/user-guide/deployments-administration/performance-tuning/write-batching.md) for supported protocols and batching behavior.

### Query options

The `query` options are valid in standalone, datanode, frontend and flownode modes, which controls the query engine's behavior.

The following table describes the options in detail:

| Key         | Type    | Default | Description                                                                         |
| ----------- | ------- | ---- | ----------------------------------------------------------------------------------- |
| parallelism | Integer | `0`  | Parallelism of the query engine. Default to 0, which means the number of CPU cores. The default for flownode is `1`. |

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

Data directory, object storage backends, and the startup probe. See [Storage Options](/user-guide/deployments-administration/configuration/storage.md).

- <AnchorAlias id="hdfs" />[HDFS](/user-guide/deployments-administration/configuration/storage.md#hdfs)
- <AnchorAlias id="aliyun-oss-credentials" />[Aliyun OSS credentials](/user-guide/deployments-administration/configuration/storage.md#aliyun-oss-credentials)

### Storage http client

Connection pool and timeouts for requests to the storage service. See [Storage http client](/user-guide/deployments-administration/configuration/storage.md#storage-http-client).

### Storage engine provider

Multiple storage backends that tables can select. See [Storage engine provider](/user-guide/deployments-administration/configuration/storage.md#storage-engine-provider).

### Object storage cache

Local write cache for data in object storage. See [Object storage cache](/user-guide/deployments-administration/configuration/storage.md#object-storage-cache).

### WAL options

GreptimeDB supports four WAL storage options—Local WAL, Remote WAL, Object Store WAL (experimental in standalone mode; [cluster mode](/enterprise/deployments-administration/object-store-wal.md) is an Enterprise preview), and Noop WAL. See the [WAL Overview](/user-guide/deployments-administration/wal/overview.md) for a comparison of the options. For detailed configurations, refer to the [Local WAL](/user-guide/deployments-administration/wal/local-wal.md), [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md), [Object Store WAL](/user-guide/deployments-administration/wal/object-store-wal.md), and [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md) documentation.

### Logging options

`frontend`, `metasrv`, `datanode`, `flownode` and `standalone` can all configure log and tracing related parameters in the `[logging]` section:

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

Write buffers, flush, compaction, caches, indexes, and scan memory for `datanode` and `standalone`. See [Region Engine Options](/user-guide/deployments-administration/configuration/region-engine.md).

- <AnchorAlias id="scan-memory-accounting" />[Scan memory accounting](/user-guide/deployments-administration/configuration/region-engine.md#scan-memory-accounting)

### Specify meta client

The `meta_client` options are valid in `datanode`, `frontend` and `flownode` mode, which specify the Metasrv client information.

```toml
[meta_client]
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

Metadata store, region failover, procedures, failure detection, and remote WAL. See [Metasrv Configuration](/user-guide/deployments-administration/configuration/metasrv.md).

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
