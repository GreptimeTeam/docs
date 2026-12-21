---
title: "GreptimeDB 部署配置"
keywords: [配置指南, 命令行选项, 配置文件, 环境变量, 协议选项, 存储选项, WAL 选项, 日志选项]
description: GreptimeDB 的配置指南，介绍了命令行选项、配置文件、环境变量、协议选项、存储选项、WAL 选项、日志选项等详细配置方法。
---

# 配置 GreptimeDB

GreptimeDB 提供了层次化的配置能力，按照下列优先顺序来生效配置（每个项目都会覆盖下面的项目）：

- Greptime 命令行选项
- 配置文件选项
- 环境变量
- 默认值

你只需要设置所需的配置项。
GreptimeDB 将为未配置的任何设置分配默认值。

## 如何设置配置项

### Greptime 命令行选项

你可以使用命令行参数指定多个配置项。
例如，以配置的 HTTP 地址启动 GreptimeDB 的独立模式：

```shell
greptime standalone start --http-addr 127.0.0.1:4000
```

有关 Greptime 命令行支持的所有选项，请参阅 [GreptimeDB 命令行界面](/reference/command-lines/overview.md)。

<AnchorAlias id="configuration-file-options" />

### 配置文件选项

你可以在 TOML 文件中指定配置项。
例如，创建一个名为 `standalone.example.toml` 的配置文件，如下所示：

```toml
[storage]
data_home = "./greptimedb_data"
type = "File"
```

然后使用命令行参数 `-c [file_path]` 指定配置文件。

```sh
greptime [standalone | frontend | datanode | flownode | metasrv] start -c config/standalone.example.toml
```

例如以 standalone 模式启动 GreptimeDB：

```bash
greptime standalone start -c standalone.example.toml
```

服务启动时遇到未知的 TOML 配置项，默认会记录 `ERROR` 级别的日志并忽略该配置项。给启动命令加上 `--strict` 可以拒绝包含未知配置项的文件。例如，启用严格模式前请先删除已移除的 `mysql.runtime_size` 和 `postgres.runtime_size`。

#### 示例文件

以下是每个 GreptimeDB 组件的示例配置文件，包括所有可用配置项。
在实际场景中，你只需要配置所需的选项，不需要像示例文件中那样配置所有选项。

- [独立模式](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/standalone.example.toml)
- [前端](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/frontend.example.toml)
- [数据节点](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/datanode.example.toml)
- [流节点](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/flownode.example.toml)
- [元服务](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/metasrv.example.toml)

### Helm 配置

当使用 Helm 在 Kubernetes 上部署 GreptimeDB 时，你可以直接在 Helm `values.yaml` 文件中做相应的设置。
请参阅 [Helm 配置项文档](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md)了解所有 Helm 支持的配置项。

对于仅在本篇文档中[可用的配置项](#配置项)，你可以通过[注入 TOML 配置文件](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#注入配置文件)来设置配置。


### 环境变量

配置文件中的每个项目都可以映射到环境变量。
例如，使用环境变量设置数据节点的 `data_home` 配置项：

```toml
# ...
[storage]
data_home = "/data/greptimedb"
# ...
```

使用以下 shell 命令以以下格式设置环境变量：

```
export GREPTIMEDB_DATANODE__STORAGE__DATA_HOME=/data/greptimedb
```

#### 环境变量规则

- 每个环境变量应具有组件前缀，例如：

  - `GREPTIMEDB_FRONTEND`
  - `GREPTIMEDB_METASRV`
  - `GREPTIMEDB_DATANODE`
  - `GREPTIMEDB_FLOWNODE`
  - `GREPTIMEDB_STANDALONE`

- 使用**双下划线 `__`**作为分隔符。例如，数据结构 `storage.data_home` 转换为 `STORAGE__DATA_HOME`。

环境变量还接受以逗号 `,` 分隔的列表，例如：

```
GREPTIMEDB_METASRV__META_CLIENT__METASRV_ADDRS=127.0.0.1:3001,127.0.0.1:3002,127.0.0.1:3003
```

对于取值为具名条目列表的配置项（例如 `region_engine`），环境变量使用条目名而不是条目在列表中的位置来定位。可以用环境变量设置某个引擎的选项，例如在 datanode 上：

```sh
export GREPTIMEDB_DATANODE__REGION_ENGINE__MITO__GLOBAL_WRITE_BUFFER_REJECT_SIZE=4GB
```

该变量会在对应条目的默认值之上覆盖这个字段；未提及的字段和条目保持原有取值，使用数字下标会被拒绝。`region_engine` 默认包含 `mito` 和 `file`，`metric` 引擎始终会被注册，因此指定 `metric` 只是为其提供配置项。与其它列表型配置一样，一旦配置文件中出现 `[[region_engine]]`，整个列表都来自配置文件，这些环境变量对该配置项不再生效。

## 配置项

本节将介绍主要的配置项，请前往 GitHub 查看[所有配置项](https://github.com/GreptimeTeam/greptimedb/blob/VAR::greptimedbVersion/config/config.md)。

### 运行时选项

GreptimeDB 在多个专用的 Tokio 运行时上执行后台任务。
这些选项适用于所有子命令（`standalone`、`datanode`、`frontend` 和 `metasrv`）。

```toml
[runtime]
# 执行全局读操作的运行时线程数。
# 默认为 max(num_cpus, 2)。
global_rt_size = 8

# 执行 compaction 操作的线程数。
# 默认为 max(num_cpus / 2, 2)。
compact_rt_size = 4

# compaction 操作的最大阻塞线程数。
# compaction picker 的 CPU 工作运行在 compact 运行时的阻塞线程池中，
# 该限制可防止 compaction 规划的突发负载耗尽所有可用 CPU。
# 默认为 max(num_cpus / 2, 2)。显式设置为 0 时会被调整为 1。
compact_rt_max_blocking_threads = 4
```

| 配置项                                  | 类型   | 默认值                   | 描述                                                                                                                                   |
| --------------------------------------- | ------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime.global_rt_size`                | 整数   | `max(num_cpus, 2)`       | 执行全局读操作的运行时线程数。                                                                                                          |
| `runtime.compact_rt_size`               | 整数   | `max(num_cpus / 2, 2)`   | 执行 compaction 操作的线程数。                                                                                                          |
| `runtime.compact_rt_max_blocking_threads` | 整数 | `max(num_cpus / 2, 2)`   | compaction 操作的最大阻塞线程数。compaction picker 的 CPU 工作运行在该阻塞线程池中。显式设置为 `0` 时会被调整为 `1`。                    |

#### 实验性查询与写入调度

`[runtime.experimental_workload_scheduler]` 配置 datanode 和 standalone 的查询与写入任务加权调度，默认禁用。Frontend 可解析该配置，但不会启用调度器。
查询和写入均有待执行任务时，调度器按权重分配运行时间；一侧空闲时，另一侧可以使用剩余时间。

```toml
[runtime.experimental_workload_scheduler]
enable = false
query_weight = 2
write_weight = 8
sample_every_polls = 16
```

`query_weight` 和 `write_weight` 的默认值分别为 `2` 和 `8`，均须大于 `0`。`sample_every_polls` 指定两次公平性采样之间的 poll 次数，默认值为 `16`，必须大于 `0`。

### 写入内存限制选项

内存限制选项控制所有协议（HTTP、gRPC、Arrow Flight 和 PostgreSQL `COPY FROM STDIN`）并发写入请求使用的总内存。
这些选项适用于 `frontend` 和 `standalone` 子命令。

```toml
# 所有并发写入请求体和消息的最大总内存
# 设置为 0 表示禁用限制（默认为无限制）
max_in_flight_write_bytes = "1GB"

# 写入字节配额耗尽时的策略
# 可选值：`wait`（默认，10 秒超时）、`wait(<duration>)`（例如 `wait(30s)`）、`fail`
write_bytes_exhausted_policy = "wait"
```

| 配置项                          | 类型   | 默认值    | 描述                                                                                                                                                                                                              |
| ------------------------------- | ------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `max_in_flight_write_bytes`     | 字符串 | `0`     | 所有并发写入请求体和消息（HTTP、gRPC、Flight、PostgreSQL `COPY FROM STDIN`）的最大总内存。设置为 `0` 表示禁用限制（无限制）。支持的单位：`B`、`KB`、`MB`、`GB` 等。示例：`1GB` 将并发写入总量限制为 1GB。                              |
| `write_bytes_exhausted_policy`  | 字符串 | `wait`  | 写入字节配额耗尽时的策略。可选值：`wait`（默认，等待最多 10 秒）、`wait(<duration>)`（自定义超时时间，例如 `wait(30s)`）、`fail`（立即拒绝请求）。                                                      |

配额还包括解码器保留的缓冲区，以及普通表批次从 Protobuf 转换为 Arrow 所需的预估内存。批次和请求已有的内存预留合计不能超出配额。转换时不会等待额外内存。配置等待策略后，临时争用会返回可重试的错误。如果单个请求就超过配额，请减小批次。

<AnchorAlias id="datanode-查询并发限制" />

### 查询并发限制

这些选项适用于 `datanode` 和 `standalone`。限制按并发的 region 读取流计数，一条查询可能占用多个名额。
读取流结束或关闭后释放名额。达到限制时，新读取流等待可用名额；超过等待时间后查询失败。

```toml
max_concurrent_queries = 0
concurrent_query_limiter_timeout = "100ms"
```

| 配置项 | 类型 | 默认值 | 描述 |
| --- | --- | --- | --- |
| `max_concurrent_queries` | 整数 | `0` | 单个进程中并发的 region 读取流数量上限。`0` 表示不限制。 |
| `concurrent_query_limiter_timeout` | 字符串 | `100ms` | 等待可用名额的最长时间。 |

<AnchorAlias id="protocol-options" />

### 协议选项

协议选项适用于 `frontend` 和 `standalone` 子命令，它指定了协议服务器地址和其他协议相关的选项。
其中，`http.enable_api_server` 可用于启动一个专门对外提供服务的公共 HTTP API Server，它只暴露 `/v1` API 和 `/dashboard`，而主 HTTP Server 继续用于内部和运维端点。
这种分离方式适合希望将 GreptimeDB 暴露给终端用户或应用程序、同时又不暴露 health、metrics、config、debug 等管理路径的场景。
使用时，将 `http.enable_api_server = true`，并把 `http.api_server_addr` 配置为你希望对外暴露的地址，同时将 `http.addr` 保持为仅供运维访问的内部地址。

:::tip 提示
HTTP 协议配置适用于所有 GreptimeDB 组件：`frontend`、`datanode`、`flownode` 和 `metasrv`。
:::

下面的示例配置包含了所有协议选项的默认值。
你可以在配置文件中更改这些值或禁用某些协议。
例如禁用 OpenTSDB 协议支持，可以将 `enable` 参数设置为 `false`。
请注意，为了保障数据库的正常工作，无法禁用 HTTP 和 gRPC 协议。

```toml
[http]
addr = "127.0.0.1:4000"
timeout = "0s"
body_limit = "64MB"
enable_cors = true
# cors_allowed_origins = ["https://example.com"]  # 可选：自定义 HTTP CORS 允许的来源
# 启用专用公共 HTTP API Server（仅提供 /v1 和 /dashboard）
enable_api_server = false
api_server_addr = "127.0.0.1:4006"
[grpc]
bind_addr = "127.0.0.1:4001"
runtime_size = 8
enable_cors = false
# cors_allowed_origins = ["https://example.com"]  # 可选：限制 gRPC-Web 的来源；空列表允许任意来源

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
# 需要缓冲到 COPY 结束的 COPY ... FROM STDIN 载荷（influxdb、otlp、promwrite 格式）的最大大小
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
# InfluxDB 协议自动创建表时使用的默认 merge 模式。
# 可选值："last_non_null"、"last_row"。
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

启用相应协议后，GreptimeDB 默认支持写入 Prometheus Remote Write 2.0 原生直方图和
OTLP/HTTP 累积或增量指数直方图。
原始增量数据的查询语义请参阅[查询增量指数直方图](/user-guide/ingest-data/for-observability/opentelemetry.md#查询增量指数直方图)。

`prom_store.store_exemplars` 控制 Prometheus Remote Write v1 和 v2 的 exemplar 存储。OTLP 指标的 exemplar 存储由 `otlp.store_exemplars` 单独控制。
要存储 exemplar，须设置 `prom_store.with_metric_engine = true`，且源指标须写入 Metric Engine 逻辑表。
关闭某个协议的 exemplar 存储后，GreptimeDB 会跳过该协议新收到的 exemplar，照常写入指标数据点。
已存储的 exemplar 仍可通过 `/v1/prometheus/api/v1/query_exemplars` 查询。

下表描述了每个选项的详细信息：

| 选项       | 键                 | 类型   | 描述                                                         |
| ---------- | ------------------ | ------ | ------------------------------------------------------------ |
| http       |                    |        | HTTP 服务器选项                                              |
|            | addr               | 字符串 | 服务器地址，默认为 "127.0.0.1:4000"                          |
|            | timeout            | 字符串 | HTTP 请求超时时间。设为 `0s` 可禁用超时（默认值为 `0s`）。启用批量写入时的行为请参阅[服务端写入批量处理](#服务端写入批量处理)。 |
|            | body_limit         | 字符串 | HTTP 最大体积大小，默认为 "64MB"                             |
|            | enable_cors        | 布尔值 | 是否启用 HTTP CORS 支持，默认为 true。 |
|            | cors_allowed_origins | 数组 | 自定义 HTTP CORS 允许的来源。 |
|            | enable_api_server    | 布尔值 | 是否启动专用公共 HTTP API Server。该 Server 仅提供 `/v1` API 和 `/dashboard`，可安全地对外暴露给终端用户。主 HTTP Server（`addr`）用于内部使用。默认禁用；设为 `true` 可启用。 |
|            | api_server_addr      | 字符串 | 专用公共 HTTP API Server 的绑定地址，默认为 `"127.0.0.1:4006"`。仅在 `enable_api_server` 为 `true` 时生效。 |
| grpc       |                    |        | gRPC 服务器选项                                              |
|            | bind_addr               | 字符串 | gRPC 服务绑定地址，默认为 "127.0.0.1:4001"                          |
|            | runtime_size       | 整数   | 服务器工作线程数量，默认为 8                                 |
|            | enable_cors        | 布尔值 | 是否为浏览器的 gRPC-Web 调用启用 CORS。仅对 frontend 的公共 gRPC 服务器生效，包括 `standalone` 模式；内部 gRPC 服务器（`internal_grpc`）始终禁用 CORS。默认为 false。 |
|            | cors_allowed_origins | 数组 | gRPC-Web CORS 允许的来源，例如 `https://example.com`，按原文精确匹配（需包含协议，不带末尾斜杠）。仅在 `enable_cors = true` 时生效。默认为空列表，允许任意来源；应使用 `[]`，不要使用会导致启动失败的 `["*"]`。 |
|            | max_connection_age   | 字符串  | gRPC 连接在服务端保持的最长时间。参见 ["MAX_CONNECTION_AGE"](https://grpc.io/docs/guides/keepalive/)。默认不设置。示例："1h" 表示 1 小时，"30m" 表示 30 分钟 |
|            | flight_compression   | 字符串  | Frontend 的 Arrow IPC 服务的压缩模式。可用选项：`none`：禁用所有压缩，`transport`：仅启用 gRPC 传输压缩（zstd），`arrow_ipc`：仅启用 Arrow IPC 压缩（lz4），`all`：启用所有压缩。默认值为 `arrow_ipc`。|
| mysql      |                    |        | MySQL 服务器选项                                             |
|            | enable             | 布尔值 | 是否启用 MySQL 协议，默认为 true                             |
|            | addr               | 字符串 | 服务器地址，默认为 "127.0.0.1:4002"                          |
|            | keep_alive         | 字符串 | 服务端保持连接时间。设为 `0s` 可禁用。 |
|            | prepared_stmt_cache_size | 整数 | MySQL prepared statement 缓存的最大条目数，默认为 10000。 |
| influxdb   |                    |        | InfluxDB 协议选项                                            |
|            | enable             | 布尔值 | 是否在 HTTP API 中启用 InfluxDB 协议，默认为 true            |
|            | default_merge_mode | 字符串 | InfluxDB 协议自动创建表时使用的默认 merge 模式。可选值：`last_non_null`、`last_row`。默认值：`last_non_null` |
| opentsdb   |                    |        | OpenTSDB 协议选项                                            |
|            | enable             | 布尔值 | 是否启用 OpenTSDB 协议，默认为 true                          |
| jaeger     |                    |        | Jaeger 协议选项                                              |
|            | enable             | 布尔值 | 是否在 HTTP API 中启用 Jaeger 协议，默认为 true              |
| otlp       |                    |        | OpenTelemetry 协议选项                                       |
|            | enable             | 布尔值 | 是否在 HTTP API 中启用 OpenTelemetry 协议，默认为 true       |
|            | trace_ingest_chunk_size | 整数 | 每个 trace 写入分块的最大 span 数量。设为 `0` 可禁用分块。 |
|            | trace_aux_cache_size | 字符串 | 每个 Frontend 跨数据库缓存 Trace 服务名和操作名等键的内存预算。默认为主机或 Pod 内存的 1/128，至少为 32 MiB。设为 `0` 可禁用。 |
|            | experimental_enable_resource_info | 布尔值 | 是否从 OTLP metrics 的 resource attributes 合成 `greptime_otel_resource_info` 表，让只有指标的 service 进入[语义图](/user-guide/semantic-layer/semantic-graph.md)。默认为 `false`。 |
|            | store_exemplars | 布尔值 | 是否存储通过 HTTP 或 PostgreSQL `COPY` 接收的 OTLP 指标中的 exemplar。默认为 `false`。 |
| prom_store |                              |        | Prometheus 远程存储选项。 |
|            | enable                       | 布尔值 | 是否在 HTTP API 中启用 Prometheus 远程读写，默认为 true                                                                                                                                                         |
|            | with_metric_engine           | 布尔值 | 通过 HTTP 或 PostgreSQL `COPY` 写入 Prometheus Remote Write 或 OTLP 指标时，是否使用 Metric Engine 创建指标表。默认为 `true`。 |
|            | prom_validation_mode     | 字符串 | 控制 Prometheus Remote Write 1.0 标签值的 UTF-8 解码。默认的 `strict` 模式拒绝无效 UTF-8，`lossy` 和 `unchecked` 会将其替换为 U+FFFD。标签名有单独的校验规则。Remote Write 2.0 忽略此选项，符号表中包含无效 UTF-8 时会拒绝请求。 |
|            | store_exemplars | 布尔值 | 是否存储通过 HTTP 或 PostgreSQL `COPY` 接收的 Prometheus Remote Write 1.0 和 2.0 请求中的 exemplar。默认为 `false`。 |
| postgres   |                    |        | PostgresSQL 服务器选项                                       |
|            | enable             | 布尔值 | 是否启用 PostgresSQL 协议，默认为 true                       |
|            | addr               | 字符串 | 服务器地址，默认为 "127.0.0.1:4003"                          |
|            | keep_alive         | 字符串 | 服务端保持连接时间。设为 `0s` 可禁用。 |
|            | max_copy_in_payload | 字符串 | 需要缓冲到 COPY 结束的 `COPY ... FROM STDIN` 载荷的最大大小，类似一个 HTTP 请求体：适用于 `influxdb`、`otlp`（所有信号）和 `promwrite` 格式，无论语句中是否指定了表名。默认 `64MB`；`csv`、`jsonl` 和 `arrow` 格式流式写入，不受该选项限制。支持的单位：`B`、`KB`、`KiB`、`MB`、`MiB`、`GB`、`GiB`、`TB`、`TiB`、`PB`、`PiB`。设为 `0` 表示不限制；其他值必须至少为 1 字节。参见[载荷大小与内存限制](/user-guide/protocols/postgresql-copy-in.md#载荷大小与内存限制)。 |

在 Frontend 或 Standalone 的配置文件顶层设置 `auto_create_physical_table_timestamp_unit`，可以指定 Metric Engine 自动创建物理表时使用的时间索引单位。可选值为 `Second`、`Millisecond`（默认）、`Microsecond` 和 `Nanosecond`。新逻辑表继承物理表的时间单位。修改该配置不会改变已有表，也不会提高客户端发送的时间戳精度。

对 MySQL，Postgres 和 gRPC 接口，我们支持 TLS 配置

| Option                                   | Key         | Type    | Description                                      |
|------------------------------------------|-------------|---------|--------------------------------------------------|
| `mysql.tls`，`postgres.tls` 或 `grpc.tls` |             |         | MySQL 或 Postgres 的 TLS 配置                    |
|                                          | `mode`      | String  | TLS 模式，支持 `disable`, `prefer` and `require` |
|                                          | `cert_path` | String  | TLS 证书文件路径                                 |
|                                          | `key_path`  | String  | TLS 私钥文件路径                                 |
|                                          | `watch`     | Boolean | 监控文件变化，自动重新加载证书或私钥。`grpc.tls` 不支持自动重新加载，请保持 `grpc.tls.watch` 为 `false`。 |

#### HTTP TLS

所有组件都可以提供 HTTPS 服务。请分别配置各组件，命令行参数 `--tls-*` 不控制 HTTP 的 TLS 设置。

```toml
[http.tls]
mode = "require"
cert_path = "/path/to/server.crt"
key_path = "/path/to/server.key"
```

`disable`（默认）和 `prefer` 提供明文 HTTP 服务。`require`、`verify_ca` 和 `verify_full` 只提供 HTTPS 服务。配置同时作用于 `http.addr` 和可选的 `http.api_server_addr`。启用 HTTPS 后，请将主监听地址上的健康检查和指标抓取也切换到 HTTPS。HTTP 服务不校验客户端证书，也不支持自动重新加载证书。更换证书或私钥后请重启组件。

### 服务端写入批量处理

你可以在 standalone 或 frontend 配置文件中配置写入批量处理。以下示例为写入普通表的 InfluxDB 请求启用批量处理：

```toml
[pending_rows_batcher]
protocols = ["influxdb"]
pending_rows_flush_interval = "500ms"
```

有关支持的协议和批量处理行为，请参阅[服务端写入批量处理](/user-guide/deployments-administration/performance-tuning/write-batching.md)。

### 查询选项

`查询`选项在 standalone、datanode 和 frontend 模式下有效，用于控制查询引擎的行为。

下表详细描述了这些选项：

| 选项        | 键                 | 类型   | 描述                                                                 |
| ----------- | ------------------ | ------ | -------------------------------------------------------------------- |
| parallelism | 整数   | `0`    | 查询引擎的并行度。默认为 0，表示 CPU 核心数。                                |

示例配置：

```toml
[query]
parallelism = 0
```

在 MySQL 或 PostgreSQL 连接中，可用 [`SET` 和 `SHOW VARIABLES`](/reference/sql/show.md#show-variables) 设置和查看当前会话支持的查询选项。会话中的 `query.parallelism` 取值范围为 `1` 到 `1024`，只有服务端配置可以用 `0` 表示自动设置。

#### 原生 PromQL 和查询缓存

以下实验性选项默认关闭。

在 Frontend 或 Standalone 上设置 `query.experimental_native_promql = true`，可对兼容的 PromQL 查询启用原生引擎。会话或请求可以覆盖该默认值。详见[原生 PromQL](/user-guide/query-data/promql.md#原生-promql)。

**PromQL 范围查询结果。** 在每个 Frontend 或 Standalone 实例上启用本地缓存，可复用符合条件的范围查询结果。例如，`rate(http_requests_total[5m])` 可以使用缓存。即时查询和 `http_requests_total` 这样的裸选择器会绕过缓存。

```toml
[promql_rollup_cache]
enable = true
tail = "5m"
ttl = "30m"
```

- `tail` 以当前系统时间为准。时间戳大于或等于当前时间减去 `tail` 的结果点都不缓存，与查询结束时间无关。
- `ttl` 限制从首次读取算起的缓存有效期。写入不会使缓存失效，迟到和补写的数据最长可能要等一个 `ttl` 才能查到。在 `query_range` 请求中使用 `nocache=true` 可直接读取最新结果，但不会更新已有缓存。补写后如需清空缓存，请向**每个**实例的主 HTTP 监听地址发送 `POST /debug/reset_promql_rollup_cache`。该接口仅在开启缓存时可用，认证规则与其他 `/debug` 接口相同。
- `max_bytes` 默认为主机或 Pod 内存的 1/128，最小 32 MiB，最大 8 GiB。无法检测内存时使用 32 MiB。

**时间片聚合缓存。** 在 Datanode 或 Standalone 上设置 `query.experimental_slice_agg_cache = true`，可为时间范围有界且符合条件的 Mito 表聚合查询复用部分聚合结果。Metric Engine 表的扫描会绕过此缓存。单次请求可以用 `x-greptime-hints: query.experimental_slice_agg_cache=true` 覆盖该选项。只有扫描器确认时间片的数据指纹未变时才会复用，发生变化的时间片会重新计算。

| `[query]` 下的配置项 | 默认行为 |
| --- | --- |
| `experimental_slice_agg_cache_size` | 系统内存的 1/16，最多 512 MiB。无法检测内存时使用 256 MiB。 |
| `experimental_slice_agg_cache_slice_width` | 不足 1 小时的窗口不缓存。窗口达到 1 小时、6 小时和 3 天时，时间片宽度分别为 5、15 和 30 分钟。引擎可以增大时间片宽度，以对齐分组窗口或限制时间片数量。也可以指定固定时长。 |
| `experimental_slice_agg_cache_idle_timeout` | 条目连续 `1h` 未被读取后移除。 |

#### 实验性磁盘溢写和内存分配

以下 `[query]` 配置适用于 standalone、datanode 和 frontend。
`memory_pool_size` 支持绝对大小（如 `"2GiB"`）或百分比（如 `"50%"`）。百分比基于 cgroup 内存限额计算；未设置 cgroup 限额时，使用主机总内存。默认不限制；设置 `memory_pool_size = "0"` 或 `memory_pool_size = "unlimited"` 可禁用限制。

| 配置项 | 默认值 | 描述 |
| --- | --- | --- |
| `experimental_memory_pool_policy` | `"greedy"` | `greedy` 按申请顺序分配内存；`fair` 将不可溢写预留之外的可用内存均分给可溢写预留。仅在 `memory_pool_size` 为非零限制时生效。 |
| `experimental_spill_mode` | `"default"` | `default` 使用 DataFusion 默认的系统临时目录；`custom` 启用自定义目录、配额和压缩；`disabled` 禁止创建溢写文件，需要溢写的查询会失败。 |
| `experimental_spill_path` | 未设置 | 溢写目录。仅在 `custom` 模式下生效；未设置时使用系统临时目录。 |
| `experimental_spill_max_temp_directory_size` | `"1GiB"` | 溢写文件的总大小上限，仅在 `custom` 模式下生效。 |
| `experimental_spill_compression` | `"uncompressed"` | `uncompressed`、`lz4_frame` 或 `zstd`，仅在 `custom` 模式下生效。 |

配置示例：

```toml
[query]
memory_pool_size = "2GiB"
experimental_memory_pool_policy = "fair"
experimental_spill_mode = "custom"
experimental_spill_path = "/var/lib/greptimedb/spill"
experimental_spill_max_temp_directory_size = "10GiB"
experimental_spill_compression = "zstd"
```

<AnchorAlias id="storage-options" />

#### SQL 访问远程存储

集群部署时，请在 Frontend 和 Datanode 上配置以下选项。单机部署只需配置 Standalone。这些选项适用于 `COPY`、数据库导出导入和外部表访问的对象存储。Frontend 检查 SQL 语句，Datanode 在扫描外部表时也会执行检查。

```toml
[query]
remote_allowed_hosts = ["storage.example.com:9000"]
allow_server_credentials = false
```

- `remote_allowed_hosts` 默认为空列表，允许访问任意主机。可填写主机名，也可用 `*.example.com` 匹配子域名（不包括父域名）。指定端口后，只允许访问该端口。列表非空时，GreptimeDB 禁用重定向，并检查每个请求，包括获取凭据的请求。请列入实际需要的端点，例如 GCS 服务账号需要的 `oauth2.googleapis.com` 或 OSS 使用的 `*.oss-<region>.aliyuncs.com`。匹配主机上的所有路径均可访问，因此请勿列入实例元数据服务或内部管理服务。
- `allow_server_credentials` 默认为 `true`。设为 `false` 后，须在 SQL 连接选项中提供凭据，或对支持匿名访问的 OSS 设置 `allow_anonymous = 'true'`。如果部署允许执行不受信任的 SQL，请按示例同时配置这两项，仅列入所需主机。

### 存储选项

`存储`选项在 `datanode` 和 `standalone` 模式下有效，它指定了数据库数据目录和其他存储相关的选项。

Datanode 和 Standalone 启动时会逐一探测所有非 File 存储，包括 `[[storage.providers]]` 中的存储提供方。启动探测默认开启（`storage.probe_on_startup = true`）。检查会在各存储根目录的 `.greptime_probe/` 下写入、读取、覆盖、列举并删除临时对象。探测失败会阻止启动。如果凭据只允许访问更窄的前缀，请先在该前缀下确认所需的操作都能成功，再在 `[storage]` 中设置 `probe_on_startup = false`。此设置会关闭所有存储提供方的启动探测。

GreptimeDB 支持将数据保存在本地文件系统，AWS S3 以及其兼容服务（比如 MinIO、RustFS、digitalocean space、腾讯 COS、百度对象存储（BOS）等），Azure Blob Storage、阿里云 OSS 和 HDFS（Hadoop Distributed File System）。

| 选项    | 键                | 类型   | 描述                                                |
| ------- | ----------------- | ------ | --------------------------------------------------- |
| storage |                   |        | 存储选项                                            |
|         | type              | 字符串 | 存储类型，支持 "File"、"S3"、"Gcs"、"Azblob"、"Oss" 和 "Hdfs"。           |
| File    |                   |        | 本地文件存储选项，当 type="File" 时有效             |
|         | data_home         | 字符串 | 数据库存储根目录，默认为 "./greptimedb_data"          |
|         | copy_root         | 字符串 | 单机模式下 SQL 访问本地文件的根目录（默认为 `<data_home>/copy`）。`COPY` 语句和外部表中的相对路径将在该目录下解析；仅当绝对路径位于该目录内时才被接受。分布式部署始终禁止 SQL 访问本地文件。升级指引请参阅[迁移本地 SQL 文件访问](/user-guide/deployments-administration/migrate-local-sql-file-access.md)。 |
| S3      |                   |        | AWS S3 存储选项，当 type="S3" 时有效                |
|         | name            | 字符串 |  存储提供商名字，默认为 `S3`               |
|         | bucket            | 字符串 | S3 桶名称                                           |
|         | root              | 字符串 | S3 桶中的根路径                                     |
|         | endpoint          | 字符串 | S3 的 API 端点                                      |
|         | region            | 字符串 | S3 区域                                             |
|         | access_key_id     | 字符串 | S3 访问密钥 id                                      |
|         | secret_access_key | 字符串 | S3 秘密访问密钥                                     |
|         | enable_virtual_host_style | 布尔值 | 使用 virtual-host-style 域名而不是 path-style 域名调用 API，默认为 false |
| Oss     |                   |        | 阿里云 OSS 存储选项，当 type="Oss" 时有效           |
|         | name            | 字符串 |  存储提供商名字，默认为 `Oss`               |
|         | bucket            | 字符串 | OSS 桶名称                                          |
|         | root              | 字符串 | OSS 桶中的根路径                                    |
|         | endpoint          | 字符串 | OSS 的 API 端点                                     |
|         | access_key_id     | 字符串 | OSS 访问密钥 id                                     |
|         | access_key_secret | 字符串 | OSS 秘密访问密钥                                    |
| Azblob  |                   |        | Azure Blob 存储选项，当 type="Azblob" 时有效        |
|         | name            | 字符串 |  存储提供商名字，默认为 `Azblob`               |
|         | container         | 字符串 | 容器名称                                            |
|         | root              | 字符串 | 容器中的根路径                                      |
|         | endpoint          | 字符串 | Azure Blob 存储的 API 端点                          |
|         | account_name      | 字符串 | Azure Blob 存储的账户名                             |
|         | account_key       | 字符串 | 访问密钥                                            |
|         | sas_token         | 字符串 | 共享访问签名                                        |
| Gcs     |                   |        | Google Cloud Storage 存储选项，当 type="Gcs" 时有效 |
|         | name            | 字符串 |  存储提供商名字，默认为 `Gcs`               |
|         | root              | 字符串 | GCS 桶中的根路径                                    |
|         | bucket            | 字符串 | GCS 桶名称                                          |
|         | scope             | 字符串 | GCS 权限                                            |
|         | credential_path   | 字符串 | GCS 访问证书                                        |
|         | endpoint          | 字符串 | GCS 的 API 端点                                     |
| Hdfs | | | HDFS 存储选项，`type="Hdfs"` 时生效。 |
| | name | String | 存储后端名称。 |
| | root | String | HDFS 数据根目录。 |
| | name_node | String | NameNode URI，例如 `hdfs://127.0.0.1:9000`。 |
| | options | Map | 传给 HDFS 客户端的字符串键值对。 |

文件存储配置范例：

```toml
[storage]
data_home = "./greptimedb_data"
type = "File"
```

s3 配置范例：

```toml
[storage]
type = "S3"
bucket = "test_greptimedb"
root = "/greptimedb"
access_key_id = "<access key id>"
secret_access_key = "<secret access key>"
```

#### HDFS

`datanode` 和 `standalone` 支持通过 `Hdfs` 后端保存数据文件。官方默认构建包含 HDFS 支持；自定义构建需要启用 `hdfs-object-store` feature。

```toml
[storage]
type = "Hdfs"
root = "/greptimedb"
name_node = "hdfs://127.0.0.1:9000"

[storage.options]
"dfs.client.block.write.replace-datanode-on-failure.enable" = "true"
```

#### 阿里云 OSS 凭证

阿里云 OSS 按以下顺序获取凭证，使用第一个可用的凭证：

1. `storage` 中配置的 AccessKey。
2. 环境变量中的 AccessKey。
3. OIDC 凭证（`AssumeRoleWithOIDC`），包括 ACK 中配置的 RRSA 角色。
4. 从实例元数据获取的 ECS RAM Role 凭证。

在 ACK 中，如果 RRSA 和 ECS RAM Role 凭证同时可用，OSS 会使用 RRSA 角色。
无需设置 `ALIBABA_CLOUD_ECS_METADATA_DISABLED=true` 来选择该角色。

### 存储服务的 http 客户端

`[storage.http_client]` 设置了向存储服务发送请求的 http 客户端的各种配置。

仅当存储服务类型是“S3”，“Oss”，“Azblob”或“Gcs”时生效。

| Key                      | 类型  | 默认值        | 含义                                                          |
|--------------------------|-----|------------|-------------------------------------------------------------|
| `pool_max_idle_per_host` | 数字  | `1024`       | http 连接池中对每个 host 的最大空闲连接数。                                 |
| `connect_timeout`        | 字符串 | `30s` | http 客户端在进行连接时的超时                                           |
| `timeout`                | 字符串 | `30s` | 总的 http 请求超时，包括了从建立连接到接收完返回值为止的时间。也可视为一个请求从开始到结束的一个完整的截止时间。 |
| `pool_idle_timeout`      | 字符串 | `90s` | 对空闲连接进行保活（ "keep-alive" ）的超时。                               |

### 存储引擎提供商

`[[storage.providers]]` 用来设置存储引擎的提供商列表。基于这个配置，你可以为每张表指定不同的存储引擎，具体请参考 [create table](/reference/sql/create.md#create-table):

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

所有配置的这些存储引擎提供商的 `name` 都可以在创建表时用作 `storage` 选项。

对于同样提供商的存储，比如你希望使用不同 S3 bucket 来作为不同表的存储引擎，你就可以设置不同的 `name`，并在创建表的时候指定 `storage` 选项。

### 对象存储缓存

在使用 AWS S3、阿里云 OSS 或 Azure Blob Storage 等远程存储服务时，查询过程中获取数据通常会很耗时，尤其在公有云环境。为了解决这个问题，GreptimeDB 提供了写入缓存机制来加速重复数据的访问。

你可以通过修改 mito 的配置调整缓存的大小和行为。

```toml
[[region_engine]]
[region_engine.mito]

write_cache_size = "10GiB"
# 在写入缓存未命中时从对象存储下载文件填充缓存
enable_refill_cache_on_read = true
```

默认情况下，当查询时发生缓存未命中，GreptimeDB 会自动从对象存储下载文件填充写入缓存（`enable_refill_cache_on_read = true`）。这可以提高后续查询性能，使频繁访问的数据保留在写入缓存中。如果你想减少网络流量或存储成本，可以通过设置 `enable_refill_cache_on_read = false` 来禁用此行为。

更详细的信息请参阅[性能调优技巧](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md)。


### WAL 选项

GreptimeDB 支持四种 WAL 存储方式：本地 WAL、Remote WAL、对象存储 WAL（单机模式为实验性功能，[集群模式](/enterprise/deployments-administration/object-store-wal.md)为企业版预览功能）和 Noop WAL。关于它们的对比，请参见 [WAL 概述](/user-guide/deployments-administration/wal/overview.md)。具体配置可参考 [本地 WAL](/user-guide/deployments-administration/wal/local-wal.md)、[Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md)、[对象存储 WAL](/user-guide/deployments-administration/wal/object-store-wal.md) 和 [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md) 文档。


### Logging 选项

`frontend`、`metasrv`、`datanode` 和 `standalone` 都可以在 `[logging]` 部分配置 log、tracing 相关参数：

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

- `dir`：日志输出目录。各组件都会为空的 `dir` 填入默认目录：datanode、standalone 和 metasrv 使用各自的 `<data_home>/logs`；frontend 和 flownode 使用 `./greptimedb_data/logs`。
- `level`: log 输出的日志等级，日志等级有 `info`, `debug`, `error`, `warn`，默认等级为 `info`。
- `enable_otlp_tracing`：是否打开分布式追踪，默认不开启。
- `enable_per_region_metrics`：是否暴露 Prometheus 的 Region 维度查询负载指标，包括 `greptime_mito_region_query_cpu_time` 和 `greptime_mito_region_query_scanned_bytes`。该选项默认关闭，因为它会为每个 Region 产生一条时间序列。通过 heartbeat 上报并在 `INFORMATION_SCHEMA.REGION_STATISTICS` 中暴露的查询统计信息不受该选项控制。
- `otlp_endpoint`：导出 tracing 的 OTLP 端点。`otlp_export_protocol` 为 `http` 时默认值为 `http://localhost:4318/v1/traces`，为 `grpc` 时默认值为 `http://localhost:4317`。未带 scheme 的端点会自动加上 `http://` 前缀。
- `otlp_export_protocol`：导出 tracing 使用的 OTLP 协议，可选值为 `http`（HTTP + 二进制 protobuf）和 `grpc`，默认为 `http`。
- `otlp_headers`：OTLP 导出请求附带的 HTTP 请求头，在 `[logging.otlp_headers]` 表中以键值对配置。仅在 `otlp_export_protocol` 为 `http` 时生效。
- `append_stdout`：是否将日志打印到 stdout。默认是`true`。
- `enable_file_logging`：是否写入日志文件，默认值为 `true`。设为 `false` 可关闭文件输出。
- `max_log_dir_size`：`dir` 中受管理日志文件的最大总大小。必要时会在写入前删除较旧的已关闭日志文件，但活动文件可能会超过此限制。设置为 `0B` 可禁用此限制。启用此限制时需要在日志目录中创建符号链接，否则初始化会失败。在 Windows 上请启用开发人员模式或保持 `0B`。
- `tracing_sample_ratio`：该字段可以配置 tracing 的采样率，如何使用 `tracing_sample_ratio`，请参考 [如何配置 tracing 采样率](/user-guide/deployments-administration/monitoring/tracing.md#指南如何配置-tracing-采样率)。

如何使用分布式追踪，请参考 [Tracing](/user-guide/deployments-administration/monitoring/tracing.md#教程使用-jaeger-追踪-greptimedb-调用链路)

### Pipeline 选项

`[pipeline]` 部分用于配置 `frontend` 和 `standalone` 的 Pipeline 缓存和 VRL 主机访问：

```toml
[pipeline]
cache_ttl = "10s"
allow_vrl_host_access = false
```

- `cache_ttl`：本地 Pipeline 缓存的存活时间，默认值为 `10s`。在集群中，在某个 Frontend 上创建或删除 Pipeline 后，最多经过该时间才会在其他 Frontend 上生效。调大该值会减少对 `greptime_private.pipelines` 表的读取，同时增加上述延迟。
- `allow_vrl_host_access`：是否允许 VRL 访问服务端的环境变量、文件系统、主机名、本地时区、网络和日志。默认值为 `false`。适用于 Pipeline 的创建、执行和试运行，包括已存储的 Pipeline；Pipeline YAML 无法覆盖此配置。仅当 Pipeline 作者可信时才设置为 `true`。修改后需要重启；集群中所有 Frontend 应使用相同配置。受限函数及升级注意事项参见 [VRL 主机访问](/reference/pipeline/pipeline-config.md#vrl-host-access)。

### 事件记录配置

记录的事件保存在 `greptime_private.events` 系统表中。

```toml
[event_recorder]
# 事件表的 TTL，默认值为 90 天。
ttl = "90d"

# 省略此项以记录当前及未来的所有事件类型。
# 使用空数组可禁用事件记录。
event_types = ["create_table", "drop_table"]
```

- `ttl`：事件表的 TTL，默认值为 `90d`。
- `event_types`：要记录的事件类型。省略时记录当前及未来的所有事件类型；设为 `[]` 可禁用事件记录。

standalone 支持以下事件类型：

```text
create_database, alter_database, drop_database,
create_flow, drop_flow,
create_table, create_logical_tables, alter_table, alter_logical_tables,
drop_table, undrop_table, purge_dropped_table, truncate_table,
create_view, drop_view, admin_function,
reconcile_catalog, reconcile_database, reconcile_table, reconcile_logical_tables
```

`undrop_table` 和 `purge_dropped_table` 仅 GreptimeDB 企业版支持。

在分布式部署中，Frontend 支持以下事件类型：

```text
admin_function
```

Metasrv 支持以下事件类型：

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

`undrop_table` 和 `purge_dropped_table` 仅 GreptimeDB 企业版支持。

<AnchorAlias id="region-engine-options" />

### Region 引擎选项

datanode 和 standalone 在 `[region_engine]` 部分可以配置不同存储引擎的对应参数。默认配置列出 `mito` 和 `file` 两个引擎；`metric` 引擎始终会被注册，写上它只是提供其选项，而不是启用该引擎。同一种引擎只能配置一次，否则服务无法启动。

也可以通过环境变量设置某个引擎的选项，参见上文的“环境变量规则”。

部分常用的选项如下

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

Mito 根据表选项和 SST format 为每个 Region 选择 memtable 实现。`default_flat_format` 为 `true` 时，没有显式设置 `sst_format` 的 Region 使用 flat SST 和 bulk memtable。`memtable.type` 是数据库或表选项，不是 `[region_engine.mito.memtable]` 引擎配置。详见[表选项](/reference/sql/create.md#表选项)。

以下是可供使用的选项

| 键                                       | 类型   | 默认值        | 描述                                                                                                                   |
| ---------------------------------------- | ------ | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `num_workers`                            | 整数   | `自动`          | 写入线程数量（默认：1/2 CPU 核心数） |
| `manifest_checkpoint_distance`           | 整数   | `10`          | 每写入 `manifest_checkpoint_distance` 个 manifest 文件创建一次 checkpoint                                              |
| `compress_manifest`                      | 布尔值 | `false`       | 是否使用 gzip 压缩 manifest 和 checkpoint 文件。                                                                          |
| `max_background_flushes`                 | 整数   | `自动` | 后台 flush 任务数（默认：1/2 CPU 核心数）。                                                                              |
| `max_background_compactions` | 整数 | 自动 | 每个 Datanode 或 Standalone 实例上可同时运行的本地 SST Compaction 任务数上限，由所有 Region 共享。后台批量 Memtable Compaction 有独立的并发上限，数值相同。默认为 CPU 核心数的 1/4。手动 Compaction 使用请求指定的并行度，但上限同样受 `max_background_compactions` 限制。 |
| `max_background_purges`                | 整数   | `自动` | 后台 purge 任务数（默认：CPU 核心数）。                                                                                  |
| `auto_flush_interval`                    | 字符串 | `10m`          | 自动 flush 超过 `auto_flush_interval` 没 flush 的 region。可以通过[表选项 `auto_flush_interval`](/reference/sql/create.md#table-options) 按表覆盖 |
| `global_write_buffer_size`               | 字符串 | 自动            | 写入缓冲区大小，默认值为内存总量的 1/8，但不会超过 1GB                                                                 |
| `global_write_buffer_reject_size`        | 字符串 | 自动            | 写入缓冲区内数据的大小超过 `global_write_buffer_reject_size` 后拒绝写入请求，默认为 `global_write_buffer_size` 的 2 倍 |
| `default_region_write_buffer_size`       | 字符串 | `0`           | 默认的单 region 写缓冲区阻塞阈值。设置为正值后，mutable memtable 内存用量达到该值的一半时，GreptimeDB 会调度 flush；达到该值时会阻塞写入，达到该值的 2 倍时会拒绝写入。设置为 `0` 会禁用默认单 region 限制。表级 `write_buffer_size` 会覆盖该值，包括显式设置为 `0` 以禁用该表的限制。 |
| `sst_meta_cache_size`                    | 字符串 | 自动          | SST 元数据缓存大小。设为 0 可关闭该缓存<br/>默认为内存的 1/8，不超过 512MB                                             |
| `vector_cache_size`                      | 字符串 | 自动            | 内存向量和 arrow array 的缓存大小。设为 0 可关闭该缓存<br/>默认为内存的 1/16，不超过 512MB                             |
| `page_cache_size`                        | 字符串 | 自动            | SST 数据页的缓存。设为 0 可关闭该缓存<br/>默认为内存的 1/8                                                             |
| `write_cache_size`                       | 字符串 | `5GiB`        | 写入缓存容量。如果磁盘空间充足，建议设置更大的值。                                                                     |
| `write_cache_ttl`                        | 字符串 | 未设置 | 写入缓存的 TTL。超过该时长未被访问的缓存文件会被淘汰。未设置时，只在缓存写满时淘汰文件。 |
| `preload_index_cache`                    | 布尔值 | `true`        | 在 region 打开时预加载索引（puffin）文件到缓存（默认：true）。<br/>启用时，索引文件会在 region 初始化期间加载到写入缓存中，<br/>这可以提高查询性能，但会延长启动时间。 |
| `index_cache_percent`                    | 整数   | `20`          | 为索引（puffin）文件分配的写入缓存容量百分比（默认：20）。<br/>剩余容量用于数据（parquet）文件。<br/>必须在 0 到 100 之间（不包括边界）。例如，对于 5GiB 的写入缓存和 20% 的分配，<br/>1GiB 保留给索引文件，4GiB 用于数据文件。 |
| `enable_refill_cache_on_read`            | 布尔值 | `true`        | 启用读取操作时的缓存回填（默认：true）。<br/>禁用时，不会在读取时回填缓存。                                            |
| `manifest_cache_size`                    | 字符串 | `256MB`       | Manifest 缓存容量（默认：256MB）。                                                                                     |
| `selector_result_cache_size`             | 字符串 | 自动            | `last_value()` 等时间线检索结果的缓存。设为 0 可关闭该缓存<br/>未设置时默认为内存的 1/16，不超过 512MB。                         |
| `range_result_cache_size` | 字符串 | 自动 | 缓存解码后的 Flat 范围扫描结果。默认为系统内存的 1/16，最多 512 MiB。设为 `0` 可关闭。加载中的数据和读取方持有的结果也会消耗缓存预算。无法预留空间时，扫描会绕过缓存。 |
| `prefilter_result_cache_size`            | 字符串 | 自动            | Prefilter 结果的缓存大小。设为 0 可关闭该缓存。<br/>未设置时默认为内存的 1/32，不超过 128MB。                         |
| `sst_write_buffer_size`                  | 字符串 | `8MB`         | SST 的写缓存大小                                                                                                       |
| `max_concurrent_scan_files` | 整数 | `384` | 最大并发扫描的 SST 文件数量。禁用 `scan_memory_limit` 时生效；使用企业版扩展数据源的扫描也受此限制。 |
| `allow_stale_entries`                 | 布尔值 | `false`       | 是否允许 replay 时读取陈旧的 WAL 条目。                                                                              |
| `scan_memory_limit` | 字符串 | `30%` | 所有查询的表扫描共享的内存限制。支持绝对大小（如 "2GB"）或可用内存百分比，并遵循容器内存限制。设为 0 或 "unlimited" 可禁用此限制。 |
| `scan_memory_mode` | 字符串 | `basic` | `basic` 统计扫描数据解码所需的估算内存。`extended` 还累计统计扫描产生的批次大小，直到扫描结束。相同的限制在 `extended` 模式下可能导致更多查询失败。 |
| `scan_memory_on_exhausted` | 字符串 | `fail` | 达到扫描内存限制时，查询立即失败。旧的 `wait` 和 `wait(<duration>)` 配置仍可加载，但会输出警告并按 `fail` 处理。 |
| `min_compaction_interval`           | 字符串 | `0m`          | 两次 compaction 之间的最小时间间隔。设为 "0m"（默认）允许 compactions 立即运行，无限制。                              |
| `schedule_compaction_after_edit`    | 布尔值 | `true`        | 是否允许在成功的 region edit 之后调度 compaction。<br/>设为 `true` 是在 region edit 后调度 compaction 的必要但不充分条件，`min_compaction_interval` 等其他约束仍可能阻止 compaction 被调度。<br/>设为 `false` 则保证 region edit 后不会调度 compaction。 |
| `default_flat_format`                | 布尔值 | `true`        | 没有显式设置 `sst_format` 的 Region 是否使用 flat SST。Flat SST 使用 bulk memtable。                                  |
| `experimental_compaction_output_parallelism` | 整数 | `1` | 每个 Compaction 输出文件的并行度，分别用于输入解码和 SST 列编码。小于 `2` 时关闭并行处理。 |
| `experimental_metadata_aggr` | 布尔值 | `true` | Mito 和 Metric Engine 表上的标量 `COUNT` 查询在过滤条件覆盖整个文件且引擎能确定准确行数时，可使用 SST 元数据计数。其余数据仍需扫描。设为 `false` 可关闭该优化。 |
| `scan_parallelism`                       | 整数   | `0`           | （已弃用，请使用 `max_concurrent_scan_files`）旧版扫描并发度选项。                                                |
| `index` | -- | -- | Mito 引擎中索引的选项。 |
| `index.build_mode` | 字符串 | `sync` | 何时为新的 SST 文件构建索引。<br/>- `sync`: 在 flush 和 compaction 写入 SST 文件的同时构建索引。<br/>- `async`: SST 文件写入后在后台构建索引。构建完成前，查询读取这些文件时不使用索引。 |
| `index.aux_path` | 字符串 | `""` | 文件系统中索引的辅助目录路径，用于存储创建索引的中间文件和搜索索引的暂存文件，默认为 `{data_home}/index_intermediate`。为了向后兼容，该目录的默认名称为 `index_intermediate`。此路径包含两个子目录：- `__intm`: 用于存储创建索引时使用的中间文件。- `staging`: 用于存储搜索索引时使用的暂存文件。 |
| `index.staging_size` | 字符串 | `2GB` | 暂存目录的最大容量。 |
| `index.staging_ttl` | 字符串 | `7d` | 暂存目录的 TTL。默认为 7 天。设为 "0s" 可禁用 TTL。 |
| `index.metadata_cache_size` | 字符串 | `64MiB` | 索引元数据的缓存大小。<br/>未设置时默认为内存的 1/32，不超过 64MiB。 |
| `index.content_cache_size` | 字符串 | `128MiB` | 索引内容的缓存大小。<br/>未设置时默认为内存的 1/16，不超过 128MiB。 |
| `index.content_cache_page_size` | 字符串 | `64KiB` | 倒排索引内容缓存的页大小。 |
| `index.result_cache_size` | 字符串 | `128MiB` | 索引查询结果的缓存大小。<br/>未设置时默认为内存的 1/16，不超过 128MiB。 |
| `inverted_index.create_on_flush`         | 字符串 | `auto`        | 是否在 flush 时构建索引<br/>- `auto`: 自动<br/>- `disable`: 从不                                                       |
| `inverted_index.create_on_compaction`    | 字符串 | `auto`        | 是否在 compaction 时构建索引<br/>- `auto`: 自动<br/>- `disable`: 从不                                                  |
| `inverted_index.apply_on_query`          | 字符串 | `auto`        | 是否在查询时使用索引<br/>- `auto`: 自动<br/>- `disable`: 从不                                                          |
| `inverted_index.mem_threshold_on_create` | 字符串 | `auto`        | 创建索引时如果超过该内存阈值则改为使用外部排序<br/>- `auto`：系统内存的 1/16<br/>- `unlimited`：关闭外排，在内存中完成所有排序<br/>- 固定大小，例如 `64MB` |
| `inverted_index.intermediate_path`       | 字符串 | `""`          | 存放外排临时文件的路径 (默认 `{data_home}/index_intermediate`).                                                        |

`auto_flush_interval` 默认为 10 分钟。在 Mito 引擎配置中显式设置的值会覆盖默认值；表级 `auto_flush_interval` 设置会覆盖引擎级配置。

`metric` 引擎针对包含大量小表的 metrics 数据进行了优化。

:::note
从 v1.2 起，metric 引擎始终启用稀疏主键编码，无法禁用。该编码仅对非空主键列进行编码，可提升写入和查询性能。配置文件中已有的 `sparse_primary_key_encoding` 设置会被接受但不产生任何效果。

稀疏主键编码后的大小上限为 16 MiB。新主键会省略第一个会使其超限的标签及后续所有标签。写入较大的标签集合前，请查看[升级指南](./upgrade.md#检查分区规则和稀疏主键)。
:::

#### 扫描内存计量

扫描内存上限默认为可用内存的 30%，并遵循容器内存限制。只要启用了上限，无论是百分比还是固定大小，都会预留其中的 15% 用于预读 Parquet 行组，其余 85% 供必要的扫描操作使用。

使用 `scan_memory_limit` 控制并发表扫描的内存用量。它与 `query.memory_pool_size`
是独立的限制，二者都不是进程总内存的上限。如果查询因内存限制而失败，请检查这两项
配置和并发查询数量。

`greptime_mito_scan_memory_usage_bytes` 报告当前扫描模式统计的内存用量，以及为预读预留的内存。
切换模式或升级时，请检查相关告警阈值。现有配置受哪些影响，请参阅
[扫描内存升级指南](/user-guide/deployments-administration/upgrade.md#扫描内存计量变更)。

`greptime_mito_scan_max_concurrent_files` 是一个 Prometheus histogram 指标（带
`type="query"` 或 `type="compaction"` 标签），用于记录每次 region 扫描限制评估或
compaction reader 计划并发扫描的文件数，而不是当前同时打开的文件数：

- `type="query"`：在对顺序扫描（sequential scan）和序列扫描（series scan）执行
  region 扫描限制评估时记录，统计该次评估计划并发读取的数据源数量（包含 memtable
  数据源），覆盖因超过 `max_concurrent_scan_files` 被拒绝的扫描以及使用
  `scan_memory_limit` 控制的扫描。一条 SQL 查询可能产生多次 region 扫描评估。
- `type="compaction"`：在构建 compaction reader 时记录，统计该 reader 合并的全部输入
  SST 文件数量。

官方 Grafana 仪表盘的 **Scan Max Concurrent Files per Instance** 面板展示了该指标的
p95、p99 和平均值。其中的 p95 和 p99 是基于直方图桶估算的分位数，不代表单条查询的精确
最大值。如果大量 `type="query"` 评估超过 100 个并发文件，可能存在过多小 SST 文件；请查询
[`INFORMATION_SCHEMA.SSTS_MANIFEST`](/reference/sql/information-schema/ssts-manifest.md)
排查，并参考[查询报 `Too many files to read concurrently` 怎么处理](/faq-and-others/faq.md#查询报-too-many-files-to-read-concurrently-怎么处理)执行诊断和 compaction。

### 设定 meta client

`meta_client` 选项适用于 `datanode` 和 `frontend` 模块，用于指定 Metasrv 的相关信息。

```toml
[meta_client]
metasrv_addrs = ["127.0.0.1:3002"]
timeout = "3s"
connect_timeout = "1s"
ddl_timeout = "10s"
tcp_nodelay = true
```

通过 `meta_client` 配置 metasrv 客户端，包括：

- `metasrv_addrs`，Metasrv 地址列表，对应 Metasrv 启动配置的 server address。
- `timeout`，操作超时时长，默认为 3 秒。
- `connect_timeout`，连接服务器超时时长，默认为 1 秒。
- `ddl_timeout`，DDL 执行的超时时间，默认 10 秒。
- `tcp_nodelay`，接受连接时的 `TCP_NODELAY` 选项，默认为 true。

### 心跳配置

在分布式模式下，心跳间隔由 Metasrv 的 `heartbeat_interval` 选项统一控制。

```toml
heartbeat_interval = "3s"

# 顶层配置项：上报心跳扩展信息时读取的环境变量
heartbeat_env_vars = ["AZ", "REGION"]
```

| 键                      | 类型   | 默认值 | 描述 |
|------------------------|--------|--------|------|
| `heartbeat_interval`   | 字符串 | `3s`   | Metasrv 的基础心跳间隔。Frontend 的心跳间隔为该值的 6 倍，Datanode/Flownode 的心跳间隔与该值相同。心跳间隔会在握手阶段由 Metasrv 协商下发，节点本地配置不会覆盖该值。 |
| `heartbeat_env_vars`       | 数组   | `[]` | 顶层配置项。启动时读取并通过心跳消息上报给 Metasrv 的环境变量键名列表。所列环境变量的值将作为心跳扩展信息发送，并存储在 Metasrv 的节点信息中。例如，`heartbeat_env_vars = ["AZ", "REGION"]` 将收集 `AZ` 和 `REGION` 环境变量。**请勿包含敏感变量**（如密钥或凭据），因为其值会被传输并存储在 Metasrv 中。 |

### 默认时区配置

`default_timezone` 选项适用于 `frontend` 模块和 `standalone` 模式，默认值为 `UTC`。
它指定了与 GreptimeDB 交互时的客户端默认时区。
如果在客户端中[指定了时区](/user-guide/timezone.md#在客户端中指定时区)，此选项将在该客户端会话中被覆盖。

```toml
default_timezone = "UTC"
```

`default_timezone` 的值可以是任何时区名称，例如 `Europe/Berlin` 或 `Asia/Shanghai`。
有关客户端时区如何影响数据的写入和查询，请参阅[时区](/user-guide/timezone.md#时区对-sql-语句的影响)文档。

<AnchorAlias id="metasrv-only-configuration" />

### 仅限于 Metasrv 的配置

Metasrv 的顶层配置项 `user_provider` 也控制管理接口的访问。默认情况下 `/admin/*` 允许匿名访问，请限制对 HTTP 端口的网络访问。配置 User Provider 后，所有管理请求（包括 `GET /admin/health`）都需要认证和管理权限。静态和文件监听两种 User Provider 允许默认权限、`rw` 和 `wo` 用户访问，拒绝 `ro` 用户。请使用 [HTTP TLS](#http-tls) 保护凭据。

`datanode.client` 选项用于配置从 Metasrv 到 Datanode 的出站 gRPC 连接。
客户端的消息大小限制独立于 `[grpc]` 服务器的消息大小限制。

```toml
# 工作主目录。
data_home = "./greptimedb_data"
# metasrv 存储后端服务器地址，默认为 etcd 实现。
# 对于 postgres 存储后端，格式为：
# "password=password dbname=postgres user=postgres host=localhost port=5432"
# 对于 mysql 存储后端，格式为：
# "mysql://user:password@ip:port/dbname"
# 对于 etcd 存储后端，格式为：
# "127.0.0.1:2379"
store_addrs = ["127.0.0.1:2379"]
# 如果不为空，metasrv 将使用此键前缀存储所有数据。
store_key_prefix = ""
# metasrv 的存储后端类型。
# 可选项：
# - `etcd_store`（默认值）
# - `memory_store`
# - `postgres_store`
# - `mysql_store`
backend = "etcd_store"
# 在 RDS 中存储元数据的表名。仅在使用 RDS kvbackend 时生效。
# **仅在 backend 为 RDS kvbackend 时使用。**
meta_table_name = "greptime_metakv"
# PostgreSQL 元数据表和选举表使用的 schema。
# 当 PostgreSQL public schema 不可写时（例如 PostgreSQL 15+ 限制 public schema），
# 请设置为一个可写的 schema。GreptimeDB 将使用 `meta_schema_name`.`meta_table_name`。
# **仅在 backend 为 `postgres_store` 时使用。**
meta_schema_name = "greptime_schema"
# 如果 PostgreSQL schema 不存在，是否自动创建。
# **仅在 backend 为 `postgres_store` 时使用。**
auto_create_schema = true
## PostgreSQL 选举的咨询锁 ID。仅在使用 PostgreSQL 作为 kvbackend 时生效。
## 仅当后端为 `postgres_store` 时使用。
meta_election_lock_id = 1
# Datanode 选择器类型。
# - `round_robin`（默认值）
# - `lease_based`
# - `load_based`
# 详情请参阅 "https://docs.greptime.com/contributor-guide/metasrv/selector/"
selector = "round_robin"
# 是否启用 region failover。
# 该功能仅适用于运行在集群模式下的 GreptimeDB，并且需要满足以下条件：
# - 使用 Remote WAL 或对象存储 WAL（企业版，预览），或使用 Local WAL 且将 `allow_region_failover_on_local_wal` 设置为 `true`
# - 使用共享存储（例如 S3）
enable_region_failover = false
## 设置启动 region 故障检测的延迟时间。
## 该延迟有助于避免在所有 Datanode 尚未完全启动时，Metasrv 过早启动 region 故障检测，从而导致不必要的 region failover。
## 尤其适用于未通过 GreptimeDB Operator 部署的集群，此时可能未正确启用集群维护模式，提前检测可能会引发误判。
region_failure_detector_initialization_delay = "10m"
# 是否允许在本地 WAL 上进行 region failover。
# **此选项不建议设置为 true，
# 因为这可能会在故障转移期间导致数据丢失。**
allow_region_failover_on_local_wal = false

## 从 metasrv 内存中删除节点信息前允许的最大空闲时间。
node_max_idle_time = "24hours"

# 用于计算分布式时间常量的基础心跳间隔。
# 心跳间隔由 metasrv 在握手期间协商，本地节点配置不会覆盖该值。
# heartbeat_interval = "3s"
# 是否启用 GreptimeDB telemetry，默认启用。
# enable_telemetry = true

# kv store backend 的 TLS 配置（适用于 etcd、PostgreSQL 和 MySQL backend）。
# 如果此处和 `store_addrs` 连接字符串中都配置了 TLS，则此处配置会覆盖 `store_addrs` 中的 TLS 设置。
[backend_tls]
mode = "prefer"
cert_path = ""
key_path = ""
ca_cert_path = ""

## 后端客户端选项。
## 目前仅适用于使用 etcd 作为元数据存储时。
[backend_client]
## 后端客户端的保持连接超时时间。
keep_alive_timeout = "3s"
## 后端客户端的保持连接间隔。
keep_alive_interval = "10s"
## 后端客户端的连接超时时间。
connect_timeout = "3s"

## MySQL 元数据后端的连接池选项。
## Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，
## 因此一个 metasrv 最多保持 2 × `max_connections` 个连接。
## 如果 `backend` 不是 `mysql_store`，metasrv 启动会失败。
# [mysql_pool]
## 每个连接池的最大连接数，取值范围为 1 到 65535。
# max_connections = 10
## 每个连接池保持打开的最小连接数。
## 不能超过 `max_connections`。
# min_connections = 0
## 从连接池获取连接的最长等待时间。
## 必须大于 `0s`，设为 `0s` 时 metasrv 启动会失败。
# acquire_timeout = "30s"
## 空闲连接在池中最长保留的时间，超过后关闭。
## 设为 `0s` 则空闲连接一直保留，直到达到 `max_lifetime` 被淘汰。
# idle_timeout = "10m"
## 连接的最长生命周期。连接归还到池中时，若已过期则关闭。
## 设为 `0s` 则连接一直保留，直到 `idle_timeout` 将其关闭。
# max_lifetime = "30m"
## 从连接池取出连接前是否先 ping 该连接。
# test_before_acquire = true

## PostgreSQL 元数据后端的连接池选项。
## Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，
## 因此一个 metasrv 最多保持 2 × `max_size` 个连接。
## 如果 `backend` 不是 `postgres_store`，metasrv 启动会失败。
# [postgres_pool]
## 每个连接池的最大连接数，取值范围为 1 到 65535。
## 默认值为物理 CPU 核数 × 4。
# max_size = 16
## 等待连接池分配可用连接的最长时间。
## `recycle_timeout` 约束取出连接前的检查，`create_timeout` 约束新建连接。
## 设为 `0s` 表示不超时。
# wait_timeout = "0s"
## 创建新连接的最长时间。
## 设为 `0s` 表示不超时。
# create_timeout = "0s"
## 从连接池取出连接前检查连接的最长时间。
## 设为 `0s` 表示不超时。
# recycle_timeout = "0s"

## gRPC 服务器选项。
[grpc]
bind_addr = "127.0.0.1:3002"
server_addr = "127.0.0.1:3002"
runtime_size = 8
## gRPC server 的最大接收消息大小。
max_recv_message_size = "512MB"
## gRPC server 的最大发送消息大小。
max_send_message_size = "512MB"
## 服务器端 HTTP/2 保持连接间隔
http2_keep_alive_interval = "10s"
## 服务器端 HTTP/2 保持连接超时时间。
http2_keep_alive_timeout = "3s"

## HTTP server 选项。
[http]
addr = "127.0.0.1:4000"
timeout = "0s"
body_limit = "64MB"
## 启用专用公共 HTTP API Server（仅提供 /v1 和 /dashboard）。
enable_api_server = false
api_server_addr = "127.0.0.1:4006"

## Procedure 选项
[procedure]

## 最大重试次数
max_retry_times = 12

## 程序的初始重试延迟
retry_delay = "500ms"

## 自动拆分较大的值。
max_metadata_value_size = "1500KiB"

## 最大运行程序数。
## 同一时间可以运行的程序最大数量。
## 如果运行的程序数量超过此限制，程序将被拒绝。
max_running_procedures = 128


# Failure detector 选项
# GreptimeDB 使用 Phi 累积故障检测器算法来检测数据节点故障。
[failure_detector]

## 判定节点故障前可接受的最大 φ 值。
## 较低的值反应更快但会产生更多误报。
threshold = 8.0

## 心跳间隔的最小标准差。
## 防止微小变化导致 φ 值激增。在心跳间隔变化很小时防止过度敏感。
min_std_deviation = "100ms"

## 心跳之间可接受的暂停时长。
## 在 φ 值上升前为学习到的平均间隔提供额外的宽限期，吸收临时网络故障或GC暂停。
acceptable_heartbeat_pause = "10000ms"

## Datanode 选项。
[datanode]

## Datanode 客户端配置。
[datanode.client]

## 操作超时时间
timeout = "10s"

## 连接服务器超时时间。默认为 `1s`，此示例设为 `10s`。
connect_timeout = "10s"

## 接受连接时的 `TCP_NODELAY` 选项，默认为 true。
tcp_nodelay = true

## gRPC 客户端可接收的最大消息大小。
max_recv_message_size = "512MB"

## gRPC 客户端可发送的最大消息大小。
max_send_message_size = "512MB"

[wal]
# 可用的 WAL 提供者：
# - `raft_engine`（默认）：metasrv 没有 raft-engine WAL 配置。
# - `kafka`：在 datanode 中使用 kafka WAL 提供者时，metasrv **必须** 配置 kafka WAL 配置。
# - `experimental_object_store`（仅 GreptimeDB 企业版，预览）：`provider` 和 `prefix` 必须与 datanode 相同。
provider = "raft_engine"

# Kafka WAL 配置。

## Kafka 集群的代理端点。
broker_endpoints = ["127.0.0.1:9092"]

## 自动为 WAL 创建 topics
## 设置为 `true` 则自动为 WAL 创建 topics
## 否则，使用名为 `topic_name_prefix_[0..num_topics)` 的 topics
auto_create_topics = true

## Topic 数量。
num_topics = 64

## Topic selector 类型。
## 可用的 selector 类型：
## - `round_robin`（默认）
selector_type = "round_robin"

## Kafka topic 通过连接 `topic_name_prefix` 和 `topic_id` 构建。
topic_name_prefix = "greptimedb_wal_topic"

## 每个分区的预期副本数。
replication_factor = 1

## 超过此时间创建 topic 的操作将被取消。
create_topic_timeout = "30s"

## kafka 客户端的连接超时时间。
## **仅在 provider 为 `kafka` 时使用。**
connect_timeout = "3s"

## Kafka 请求的总超时时间，覆盖发送请求和等待响应两个阶段。
## **仅在 provider 为 `kafka` 时使用。**
timeout = "5s"
```

| 键                                            | 类型    | 默认值               | 描述                                                                                                                                 |
| --------------------------------------------- | ------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `data_home`                                   | String  | `./greptimedb_data`               | 工作目录。                                                                                                                           |
| `bind_addr`                                   | String  | 未设置 | 已废弃，请改用 `grpc.bind_addr`。设置后会覆盖 `grpc.bind_addr`。 |
| `server_addr`                                 | String  | 未设置 | 已废弃，请改用 `grpc.server_addr`。设置后会覆盖 `grpc.server_addr`。 |
| `store_addrs`                                 | Array   | `["127.0.0.1:2379"]`     | 元数据服务地址，默认值为 `["127.0.0.1:2379"]`。支持配置多个服务地址，格式为 `["ip1:port1","ip2:port2",...]`。默认使用 Etcd 作为元数据后端。<br/>根据你的存储服务器类型配置地址，例如：<br/>- 使用 `127.0.0.1:2379` 连接到 etcd<br/>- 使用 `"password=password dbname=postgres user=postgres host=localhost port=5432"` 连接到 postgres<br/>- 使用 `"mysql://user:password@ip:port/dbname"` 连接到 mysql |
| `selector`                                    | String  | `round_robin`                | Datanode 选择器类型。<br/>- `round_robin`（默认值）<br/>- `lease_based`<br/>- `load_based`<br/>详见 [选择器](/contributor-guide/metasrv/selector.md)。                                      |
| `enable_region_failover`                      | Bool    | `false`                      | 是否启用 region failover。<br/>该功能仅适用于运行在集群模式下的 GreptimeDB，并且需要满足以下条件：<br/>- 使用 Remote WAL 或对象存储 WAL（企业版，预览），或使用 Local WAL 且将 `allow_region_failover_on_local_wal` 设置为 `true`<br/>- 使用共享存储（例如 S3）。   |
| `region_failure_detector_initialization_delay` | String  | `10m`                        | 设置启动 region 故障检测的延迟时间。该延迟有助于避免在所有 Datanode 尚未完全启动时，Metasrv 过早启动 region 故障检测，从而导致不必要的 region failover。尤其适用于未通过 GreptimeDB Operator 部署的集群，此时可能未正确启用集群维护模式，提前检测可能会引发误判。 |
| `allow_region_failover_on_local_wal`          | Bool    | `false` | 是否允许在本地 WAL 上进行 region failover。<br/>**此选项不建议设置为 true，因为这可能会在故障转移期间导致数据丢失。** |
| `node_max_idle_time` | String | `24hours` | 节点注册信息可以被清理前的空闲时长。对 Datanode，取该值与五倍 Datanode 租约时长中的较小值。 |
| `backend_tls`                                 | --      | --                   | kv store 后端的 TLS 配置，适用于 etcd、PostgreSQL 和 MySQL 后端。如果此处和 `store_addrs` 连接字符串中都配置了 TLS，则此处配置会覆盖 `store_addrs` 中的 TLS 设置。 |
| `backend_tls.mode`                            | String  | `prefer`             | kv store 后端的 TLS 模式，可选值为 `disable`、`prefer`、`require`、`verify_ca` 和 `verify_full`。 |
| `backend_tls.cert_path`                       | String  | --                   | 客户端 TLS 证书文件路径。 |
| `backend_tls.key_path`                        | String  | --                   | 客户端 TLS 私钥文件路径。 |
| `backend_tls.ca_cert_path`                    | String  | --                   | 受信任 CA 证书文件路径。 |
| `backend_client`                              | --      | --                   | 后端客户端选项。<br/>目前仅适用于使用 etcd 作为元数据存储时。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `backend_client.keep_alive_timeout`           | String  | `3s`                 | 后端客户端的保持连接超时时间。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `backend_client.keep_alive_interval`          | String  | `10s`                | 后端客户端的保持连接间隔。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `backend_client.connect_timeout`              | String  | `3s`                 | 后端客户端的连接超时时间。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `mysql_pool`                                 | --      | --                 | MySQL 元数据后端的连接池选项。<br/>Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，因此一个 metasrv 最多保持 2 × `max_connections` 个连接。<br/>如果 `backend` 不是 `mysql_store`，metasrv 启动会失败。 |
| `mysql_pool.max_connections`                 | Integer | `10`               | 每个连接池的最大连接数，取值范围为 1 到 65535。 |
| `mysql_pool.min_connections`                 | Integer | `0`                | 每个连接池保持打开的最小连接数。<br/>不能超过 `max_connections`。 |
| `mysql_pool.acquire_timeout`                 | String  | `30s`              | 从连接池获取连接的最长等待时间。<br/>必须大于 `0s`，设为 `0s` 时 metasrv 启动会失败。 |
| `mysql_pool.idle_timeout`                    | String  | `10m`              | 空闲连接在池中最长保留的时间，超过后关闭。<br/>设为 `0s` 则空闲连接一直保留，直到达到 `max_lifetime` 被淘汰。 |
| `mysql_pool.max_lifetime`                    | String  | `30m`              | 连接的最长生命周期。连接归还到池中时，若已过期则关闭。<br/>设为 `0s` 则连接一直保留，直到 `idle_timeout` 将其关闭。 |
| `mysql_pool.test_before_acquire`             | Bool    | `true`             | 从连接池取出连接前是否先 ping 该连接。 |
| `postgres_pool`                              | --      | --                 | PostgreSQL 元数据后端的连接池选项。<br/>Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，因此一个 metasrv 最多保持 2 × `max_size` 个连接。<br/>如果 `backend` 不是 `postgres_store`，metasrv 启动会失败。 |
| `postgres_pool.max_size`                     | Integer | 自动                 | 每个连接池的最大连接数，取值范围为 1 到 65535。<br/>默认值为物理 CPU 核数 × 4。 |
| `postgres_pool.wait_timeout`                 | String  | `0s`               | 等待连接池分配可用连接的最长时间。<br/>`recycle_timeout` 约束取出连接前的检查，`create_timeout` 约束新建连接。<br/>设为 `0s` 表示不超时。 |
| `postgres_pool.create_timeout`               | String  | `0s`               | 创建新连接的最长时间。<br/>设为 `0s` 表示不超时。 |
| `postgres_pool.recycle_timeout`              | String  | `0s`               | 从连接池取出连接前检查连接的最长时间。<br/>设为 `0s` 表示不超时。 |
| `grpc`                                        | --      | --                   | gRPC 服务器选项。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `grpc.bind_addr`                              | String  | `127.0.0.1:3002`     | gRPC 服务器的绑定地址。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc.server_addr`                            | String  | 未设置 | frontend 和 datanode 连接到 metasrv 的通信服务器地址。命令行参数 `--grpc-server-addr` 优先级最高，其次是已废弃的 `server_addr`。都未设置时，使用主机第一个网络接口的 IP 地址，端口与 `grpc.bind_addr` 相同。 |
| `grpc.runtime_size`                           | Integer | `8`                  | 服务器工作线程数。 |
| `grpc.max_recv_message_size`                  | String  | `512MB`              | gRPC 服务器的最大接收消息大小。 |
| `grpc.max_send_message_size`                  | String  | `512MB`              | gRPC 服务器的最大发送消息大小。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `grpc.http2_keep_alive_interval`              | String  | `10s`                | 服务器端 HTTP/2 保持连接间隔。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `grpc.http2_keep_alive_timeout`               | String  | `3s`                 | 服务器端 HTTP/2 保持连接超时时间。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `http`                                        | --      | --                   | HTTP 服务器选项。 |
| `http.addr`                                   | String  | `127.0.0.1:4000`     | HTTP 服务器地址。 |
| `http.timeout`                                | String  | `0s`                 | HTTP 请求超时时间。设为 `0s` 可禁用超时。 |
| `http.body_limit`                             | String  | `64MB`               | HTTP 最大 body 大小。 |
| `http.enable_api_server`                      | Bool    | `false`              | 是否启动专用公共 HTTP API Server。启用后，会在 `api_server_addr` 地址启动一个独立 Server，仅提供 `/v1` API 和 `/dashboard`。主 HTTP Server 保留用于内部使用。 |
| `http.api_server_addr`                        | String  | `127.0.0.1:4006`     | 专用公共 HTTP API Server 的绑定地址。仅在 `enable_api_server` 为 `true` 时生效。 |
| `backend`                                     | String  | `etcd_store`           | 元数据存储类型。<br/>- `etcd_store` (默认)<br/>- `memory_store` (纯内存存储 - 仅用于测试)<br/>- `postgres_store`<br/>- `mysql_store` |
| `meta_table_name` | String | `greptime_metakv` | 使用 RDS 存储元数据时的表名。**仅在 backend 为 RDS kvbackend 时有效。** |
| `meta_schema_name` | String | -- | 可选的 PostgreSQL schema，用于元数据表和选举表名称限定。当 PostgreSQL public schema 不可写入时（例如 PostgreSQL 15+ 限制 public schema），可设置此参数为可写入的 schema。GreptimeDB 将使用 `meta_schema_name.meta_table_name`。<br/>**仅在 backend 为 postgres_store 时有效。** |
| `auto_create_schema` | Bool | `true` | 如果 PostgreSQL schema 不存在则自动创建。启用后，系统会在创建元数据表之前执行 `CREATE SCHEMA IF NOT EXISTS <schema_name>`。这在生产环境中可能受限于手动创建 schema 的情况下非常有用。注意：PostgreSQL 用户必须具有 CREATE SCHEMA 权限才能使此功能生效。<br/>**仅在 backend 为 postgres_store 时有效。** |
| `meta_election_lock_id` | Integer | `1` | 用于领导选举的 PostgreSQL 咨询锁 id。**仅在 backend 为  postgres_store 时有效。** |
| `procedure`                                   | --      | --                   |                                                                                                                                      |
| `procedure.max_retry_times`                   | 整数    | `12`                 | Procedure 的最大重试次数。                                                                                                           |
| `procedure.retry_delay`                       | 字符串  | `500ms`              | Procedure 初始重试延迟，延迟会指数增长。 |
| `procedure.max_metadata_value_size`           | String  | `1500KiB`            | 单个 Procedure 元数据值被拆分为多个后端条目前允许的最大大小。                                                                                             |
| `procedure.max_running_procedures`            | Integer | `128`                  | 同一时间可以运行的程序最大数量。如果运行的程序数量超过此限制，程序将被拒绝。 |
| `failure_detector`                            | --      | --                   | 故障检测选项。                                                                                                                       |
| `failure_detector.threshold`                  | 浮点数  | `8.0`                | 判定节点故障前可接受的最大 φ 值。<br/>较低的值反应更快但会产生更多误报。                                                            |
| `failure_detector.min_std_deviation`          | 字符串  | `100ms`              | 心跳间隔的最小标准差。<br/>防止微小变化导致 φ 值激增。在心跳间隔变化很小时防止过度敏感。                                            |
| `failure_detector.acceptable_heartbeat_pause` | 字符串  | `10000ms`            | 心跳之间可接受的暂停时长。<br/>在 φ 值上升前为学习到的平均间隔提供额外的宽限期，吸收临时网络故障或GC暂停。                       |
| `datanode`                                    | --      | --                   |                                                                                                                                      |
| `datanode.client`                             | --      | --                   | Datanode 客户端选项。                                                                                                                |
| `datanode.client.timeout`                     | 字符串  | `10s`                | 操作超时。                                                                                                                           |
| `datanode.client.connect_timeout`             | 字符串  | `1s`                 | 连接服务器超时。                                                                                                                     |
| `datanode.client.tcp_nodelay`                 | 布尔值  | `true`               | 接受连接的 `TCP_NODELAY` 选项。                                                                                                      |
| `datanode.client.max_recv_message_size`       | 字符串  | `512MB`              | gRPC 客户端可接收的最大消息大小。                                                                                                    |
| `datanode.client.max_send_message_size`       | 字符串  | `512MB`              | gRPC 客户端可发送的最大消息大小。                                                                                                    |
| wal                                           | --      | --                   | --                                                                                                                                   |
| wal.provider                                  | String  | `raft_engine` | --                                                                                                                                   |
| wal.broker_endpoints                          | Array   | --                   | Kafka 集群的端点                                                                                                                     |
| `wal.auto_create_topics`                      | Bool    | `true`               | 自动为 WAL 创建 topics <br/>设置为 `true` 则自动为 WAL 创建 topics <br/>否则，使用名为 `topic_name_prefix_[0..num_topics)` 的 topics |
| `wal.auto_prune_interval`                     | String  | `30m`                | 定期自动裁剪远程 WAL 的时间间隔 <br/>设置为 `0s` 表示禁止自动裁剪 |
| `wal.auto_prune_logical_delete`               | Bool    | `false`              | 自动 WAL 裁剪是否只更新元数据而不调用 Kafka `DeleteRecords`。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-配置)。 |
| `wal.flush_trigger_size`                      | String  | `512MB`              | region 的 WAL 估算大小超过该值时，metasrv 触发该 region 的 flush。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-配置)。 |
| `wal.checkpoint_trigger_size`                 | String  | `128MB`              | region 的 WAL 估算大小超过该值时，metasrv 触发该 region 的 checkpoint。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-配置)。 |
| `wal.auto_prune_parallelism`                  | Integer | `10` | 自动 WAL 裁剪的最大并行任务限制，其中每个任务负责一个 kafka topic 的 WAL 裁剪 |
| `wal.num_topics`                              | Integer | `64`                 | Topic 数量                                                                                                                           |
| wal.selector_type                             | String  | `round_robin` | topic selector 类型 <br/>可用 selector 类型：<br/>- round_robin（默认）                                                              |
| wal.topic_name_prefix                         | String  | `greptimedb_wal_topic` | 一个 Kafka topic 是通过连接 topic_name_prefix 和 topic_id 构建的                                                                     |
| wal.replication_factor                        | Integer | `1` | 每个分区的副本数                                                                                                                     |
| wal.create_topic_timeout                      | String  | `30s` | 超过该时间后，topic 创建操作将被取消                                                                                                 |
| `wal.connect_timeout`                         | String  | `3s`                 | kafka 客户端的连接超时时间。<br/>**仅在 provider 为 `kafka` 时使用。**                                                               |
| `wal.timeout`                                 | String  | `5s`                 | Kafka 请求的总超时时间，覆盖发送请求和等待响应两个阶段。<br/>**仅在 provider 为 `kafka` 时使用。**                                       |
| `wal.sasl`                                    | String  | --                   | Kafka 客户端 SASL 配置                                                                                                               |
| `wal.sasl.type`                               | String  | --                   | SASL 机制，可选值：`PLAIN`, `SCRAM-SHA-256`, `SCRAM-SHA-512`                                                                         |
| `wal.sasl.username`                           | String  | --                   | SASL 鉴权用户名                                                                                                                      |
| `wal.sasl.password`                           | String  | --                   | SASL 鉴权密码                                                                                                                        |
| `wal.tls`                                     | String  | --                   | Kafka 客户端 TLS 配置                                                                                                                |
| `wal.tls.server_ca_cert_path`                 | String  | --                   | 服务器 CA 证书地址                                                                                                                   |
| `wal.tls.client_cert_path`                    | String  | --                   | 客户端证书地址（用于启用 mTLS）                                                                                                      |
| `wal.tls.client_key_path`                     | String  | --                   | 客户端密钥地址（用于启用 mTLS）                                                                                                      |

### 仅限于 `Datanode` 的配置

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

| Key              | Type   | Description                                 |
| ---------------- | ------ | ------------------------------------------- |
| node_id          | 整数   | 该 `datanode` 的唯一标识符。                |
| grpc.bind_addr   | 字符串 | gRPC 服务绑定地址，默认为`127.0.0.1:3001`。 |
| grpc.server_addr | 字符串 | 该地址用于来自主机外部的连接和通信。如果留空或未设置，服务器将自动使用主机上第一个网络接口的 IP 地址，其端口号与 `grpc.bind_addr` 中指定的相同。 |
| grpc.runtime_size | 整数   | gRPC 服务器工作线程数，默认为 8。           |
| runtime.query_rt_size | 整数   | 执行 datanode 查询操作的运行时线程数。默认值为 `max(num_cpus - 1, 2)`。 |
| runtime.ingest_rt_size | 整数   | 执行 datanode 写入操作的运行时线程数。默认值为 `max(num_cpus, 2)`。 |

所有组件共享的通用运行时选项，请参阅[运行时选项](#运行时选项)。

### 仅限于 `Frontend` 的配置

`datanode.client` 选项用于配置从 Frontend 到 Datanode 的出站 gRPC 连接。
客户端的消息大小限制独立于 `[grpc]` 服务器的消息大小限制。

`write_retry` 选项用于配置 Frontend 向 Datanode 写入时的重试次数和退避时间。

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

| Key                                             | Type   | Default | Description                              |
| ----------------------------------------------- | ------ | ------- | ---------------------------------------- |
| `datanode`                                      | --     | --      |                                          |
| `datanode.client`                               | --     | --      | Datanode 客户端选项。                    |
| `datanode.client.connect_timeout`               | 字符串 | `1s`    | 连接服务器超时。                         |
| `datanode.client.tcp_nodelay`                   | 布尔值 | `true`  | 接受连接的 `TCP_NODELAY` 选项。          |
| `datanode.client.max_recv_message_size`         | 字符串 | `512MB` | gRPC 客户端可接收的最大消息大小。        |
| `datanode.client.max_send_message_size`         | 字符串 | `512MB` | gRPC 客户端可发送的最大消息大小。        |
| `write_retry` | -- | -- | 分布式写入重试选项。 |
| `write_retry.max_retries` | 整数 | `3` | 初次写入后的最大重试次数。设为 `0` 可禁用重试。 |
| `write_retry.initial_backoff` | 字符串 | `1500ms` | 添加抖动前的初始退避时间，取值大于 `0s`。 |
| `write_retry.max_backoff` | 字符串 | `10s` | 添加抖动前的最大退避时间，取值大于或等于 `initial_backoff`。 |
| `write_retry.backoff_multiplier` | 浮点数 | `2.0` | 每次重试后的退避倍数，取值为大于或等于 `1` 的有限数。 |

遇到可重试错误时，基础退避时间按 `backoff_multiplier` 倍增长，上限为 `max_backoff`，每次等待时间都会添加随机抖动。

这些选项仅适用于分布式部署中的 Frontend，不适用于单机部署。
region 迁移或分区规则变化时，Frontend 会先刷新路由，再重试受影响的写入。
Datanode 返回部分失败时，Frontend 只重试失败的条目，不会重放已确认成功的条目。
整个 RPC 失败时，写入可能已经生效，但 Frontend 收到的是错误。
因此重试不保证 exactly-once 写入，对 append-only 表的重试可能产生重复行。
