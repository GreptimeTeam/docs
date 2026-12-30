---
keywords: [HTTP, gRPC, MySQL, PostgreSQL, InfluxDB, OTLP, Prometheus Remote Write, TLS, CORS, 配置]
description: GreptimeDB frontend 和 standalone 的监听地址、协议开关、TLS、CORS 和 exemplar 存储选项。
---

# 协议选项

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
HTTP 和 gRPC 协议始终启用。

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
原始增量数据的查询语义请参阅[查询增量指数直方图](/user-guide/ingest-data/for-observability/opentelemetry-metrics.md#查询增量指数直方图)。

`prom_store.store_exemplars` 控制 Prometheus Remote Write v1 和 v2 的 exemplar 存储。OTLP 指标的 exemplar 存储由 `otlp.store_exemplars` 单独控制。
要存储 exemplar，须设置 `prom_store.with_metric_engine = true`，且源指标须写入 Metric Engine 逻辑表。
关闭某个协议的 exemplar 存储后，GreptimeDB 会跳过该协议新收到的 exemplar，照常写入指标数据点。
已存储的 exemplar 仍可通过 `/v1/prometheus/api/v1/query_exemplars` 查询。

Exemplar 存储在单独的表中，表名为物理表名加后缀 `_metrics_exemplar`，例如 `greptime_physical_table_metrics_exemplar`。修改物理表的 TTL 不会影响该表的 TTL。

下表描述了每个选项的详细信息：

| 选项       | 键                 | 类型   | 描述                                                         |
| ---------- | ------------------ | ------ | ------------------------------------------------------------ |
| http       |                    |        | HTTP 服务器选项                                              |
|            | addr               | 字符串 | 服务器地址，默认为 "127.0.0.1:4000"                          |
|            | timeout            | 字符串 | HTTP 请求超时时间。设为 `0s` 可禁用超时（默认值为 `0s`）。启用批量写入时的行为请参阅[服务端写入批量处理](/user-guide/deployments-administration/configuration.md#服务端写入批量处理)。 |
|            | body_limit         | 字符串 | HTTP 最大体积大小，默认为 "64MB"                             |
|            | enable_cors        | 布尔值 | 是否启用 HTTP CORS 支持，默认为 true。 |
|            | cors_allowed_origins | 数组 | 自定义 HTTP CORS 允许的来源。 |
|            | enable_api_server    | 布尔值 | 是否启动专用公共 HTTP API Server。该 Server 仅提供 `/v1` API 和 `/dashboard`。对终端用户开放前，请先配置鉴权和 TLS，参见 [HTTP 端点](/reference/http-endpoints.md)。主 HTTP Server（`addr`）用于内部使用。默认禁用；设为 `true` 可启用。 |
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

## HTTP TLS

所有组件都可以提供 HTTPS 服务。请分别配置各组件，命令行参数 `--tls-*` 不控制 HTTP 的 TLS 设置。

```toml
[http.tls]
mode = "require"
cert_path = "/path/to/server.crt"
key_path = "/path/to/server.key"
```

`disable`（默认）和 `prefer` 提供明文 HTTP 服务。`require`、`verify_ca` 和 `verify_full` 只提供 HTTPS 服务。配置同时作用于 `http.addr` 和可选的 `http.api_server_addr`。启用 HTTPS 后，请将主监听地址上的健康检查和指标抓取也切换到 HTTPS。HTTP 服务不校验客户端证书，也不支持自动重新加载证书。更换证书或私钥后请重启组件。
