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

对于 Helm 未直接支持的[配置项](#配置项)，你可以通过[注入 TOML 配置文件](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#注入配置文件)来设置配置。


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

监听地址、协议开关、TLS、CORS 和 exemplar 存储，见[协议选项](/user-guide/deployments-administration/configuration/protocols.md)。

- <AnchorAlias id="http-tls" />[HTTP TLS](/user-guide/deployments-administration/configuration/protocols.md#http-tls)

### 服务端写入批量处理

你可以在 standalone 或 frontend 配置文件中配置写入批量处理。以下示例为写入普通表的 InfluxDB 请求启用批量处理：

```toml
[pending_rows_batcher]
protocols = ["influxdb"]
pending_rows_flush_interval = "500ms"
```

有关支持的协议和批量处理行为，请参阅[服务端写入批量处理](/user-guide/deployments-administration/performance-tuning/write-batching.md)。

### 查询选项

`查询`选项在 standalone、datanode、frontend 和 flownode 模式下有效，用于控制查询引擎的行为。

下表详细描述了这些选项：

| 键          | 类型   | 默认值 | 描述                                                                 |
| ----------- | ------------------ | ------ | -------------------------------------------------------------------- |
| parallelism | 整数   | `0`    | 查询引擎的并行度。默认为 0，表示 CPU 核心数。Flownode 的默认值为 `1`。                                |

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

数据目录、对象存储后端和启动探测，见[存储选项](/user-guide/deployments-administration/configuration/storage.md)。

- <AnchorAlias id="hdfs" />[HDFS](/user-guide/deployments-administration/configuration/storage.md#hdfs)
- <AnchorAlias id="阿里云-oss-凭证" />[阿里云 OSS 凭证](/user-guide/deployments-administration/configuration/storage.md#阿里云-oss-凭证)

### 存储服务的 http 客户端

访问存储服务的连接池和超时配置，见[存储服务的 http 客户端](/user-guide/deployments-administration/configuration/storage.md#存储服务的-http-客户端)。

### 存储引擎提供商

配置多个存储后端，供建表时选择，见[存储引擎提供商](/user-guide/deployments-administration/configuration/storage.md#存储引擎提供商)。

### 对象存储缓存

对象存储数据的本地写缓存，见[对象存储缓存](/user-guide/deployments-administration/configuration/storage.md#对象存储缓存)。

### WAL 选项

GreptimeDB 支持四种 WAL 存储方式：本地 WAL、Remote WAL、对象存储 WAL（单机模式为实验性功能，[集群模式](/enterprise/deployments-administration/object-store-wal.md)为企业版预览功能）和 Noop WAL。关于它们的对比，请参见 [WAL 概述](/user-guide/deployments-administration/wal/overview.md)。具体配置可参考 [本地 WAL](/user-guide/deployments-administration/wal/local-wal.md)、[Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md)、[对象存储 WAL](/user-guide/deployments-administration/wal/object-store-wal.md) 和 [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md) 文档。


### Logging 选项

`frontend`、`metasrv`、`datanode`、`flownode` 和 `standalone` 都可以在 `[logging]` 部分配置 log、tracing 相关参数：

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

`datanode` 和 `standalone` 的写缓冲、flush、compaction、缓存、索引和扫描内存，见 [Region 引擎选项](/user-guide/deployments-administration/configuration/region-engine.md)。

- <AnchorAlias id="扫描内存计量" />[扫描内存计量](/user-guide/deployments-administration/configuration/region-engine.md#扫描内存计量)

### 设定 meta client

`meta_client` 选项适用于 `datanode`、`frontend` 和 `flownode` 模块，用于指定 Metasrv 的相关信息。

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

元数据存储、Region Failover、Procedure、故障检测和 Remote WAL，见 [Metasrv 配置](/user-guide/deployments-administration/configuration/metasrv.md)。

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
