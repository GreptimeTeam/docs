---
keywords: [GreptimeDB 升级, 版本升级示例]
description: 介绍如何将 GreptimeDB 升级到最新版本，包括一些不兼容的变更和升级具体步骤。
---

# 版本升级

## 概览

本指南提供 GreptimeDB 的升级说明，包括每个版本的兼容性信息和破坏性变更。升级前，请确保查看与你的升级路径相关的破坏性变更。

升级时，请查看当前版本之后、直到目标版本为止的各版本变更。查看中间版本的变更
不代表必须逐个安装这些版本；实际升级步骤请遵循下方支持的升级路径。

升级命令、组件顺序、验证和回滚方法，请参见[升级步骤](/user-guide/deployments-administration/upgrade-procedure.md)。

完整的版本历史和功能新增，请参见[发行说明](/release-notes/)。

## 从 v1.3 试用 v1.4

试用 v1.4 预发布版时，请使用独立的数据副本。
请先查看 [v1.4 的变更](#从-v13-升级到-v14)和[升级检查清单](#升级检查清单)。
如果当前使用较早的 v1.3 补丁版本，还需检查后续补丁版本的变更。

<AnchorAlias id="从-v12-到-v13" />

<AnchorAlias id="从-v11-或更早版本到-v13" />

## 升级到 v1.3 的路径

v1.2 可以直接升级到 v1.3。从 v1.1 或更早版本升级时，请先查看[升级到 v1.2 的路径](#升级到-v12-的路径)。详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#升级到-v13-的路径)。

<AnchorAlias id="从-v10-或-v11-到-v12" />

<AnchorAlias id="从-v017-或更早版本到-v12" />

## 升级到 v1.2 的路径

v1.0 和 v1.1 可以直接升级到 v1.2。从 v0.17 或更早版本升级时，请先查看[升级到 v1.0 的路径](#升级到-v10-的路径)。详见[升级到 v1.1 或 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#升级到-v12-的路径)。

<AnchorAlias id="从-v016-到-v10" />

<AnchorAlias id="从-v017-到-v10" />

<AnchorAlias id="从更早版本升级" />

## 升级到 v1.0 的路径

v0.16 和 v0.17 可以直接升级到 v1.0。更早的版本须先升级到 v0.16。详见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#升级到-v10-的路径)。

## 各版本的破坏性变更

<AnchorAlias id="v140-beta1-之后的未发布变更" />

### v1.4.0-beta.2 之后的未发布变更

- `matches()` 改为按完整的词匹配，且不区分大小写。`matches(message, 'error')` 能匹配 `ERROR retry`，不匹配 `terror alert`。所有 Frontend 升级完成后，各节点的匹配结果保持一致。
- 全文索引的 Tantivy 后端由原生倒排索引取代。已有文件仍可读取。对于带有 Tantivy 索引的文件，请执行 `ADMIN BUILD_INDEX('table_name')` 重建索引，或等待 Compaction 重写文件，以恢复索引裁剪。查询 `information_schema.statistics` 时，请将 `greptime_index_type = 'fulltext_tantivy'` 改为 `fulltext_inverted`。
- OTLP 指标的嵌套属性现在会展开为标签并保留，可用于过滤和分组。请更新依赖原有标签集合的查询。单个属性生成的标签不要超过 64 个，每个属性集合（resource、scope 或数据点）不要超过 256 个，超出任一上限的数据点会被拒绝。

### 从 v1.4.0-beta.1 升级

如果在 v1.4.0-beta.1 上使用过 Narthex 表或 exemplar，请按以下说明处理。

- Narthex 表的时间序列 ID（`__tsid`）改用新的计算方式，已有数据保留原来的 ID。升级后请将数据写入新表。写入 Narthex 表期间，不要混合运行 v1.4.0-beta.1 和更高版本的节点。
- Narthex 物理表只能按 `__table_id`，或按 `__table_id` 和 `__tsid` 分区。创建新表时，请从分区规则中去掉其他列。
- 新写入的 exemplar 也使用新的 ID，与其他存储格式的表中样本的 `__tsid` 不同。如需在 SQL 中关联 exemplar 和样本，请使用逻辑表 ID 和标签。

<AnchorAlias id="尚未发布的-nightly-变更" />

### 从 v1.3 升级到 v1.4

#### 迁移流式 Flow

升级前执行 `SELECT flow_name, options FROM information_schema.flows`，对包含 `"flow_type":"streaming"` 的每个 Flow，保存 `SHOW CREATE FLOW flow_name` 的输出。如果跳过迁移，Flownode 仍能启动，但恢复每个流式 Flow 时都会失败并记录警告。`information_schema.flows` 中仍能查到这些 Flow，但它们不再更新结果表。

请先修改源表的 TTL，使其保留数据，再删除并[重新创建这些 Flow](/user-guide/flow-computation/manage-flow.md)。`ttl='instant'` 的源表没有可回放的历史记录。切换前就要开始保留数据，如需补写更早的数据，请使用上游副本。

没有可用时间窗口的 SQL Flow（包括简单投影）需要添加 `EVAL INTERVAL`。每次计算都可能读取整张源表。恢复写入前，请检查查询开销以及结果表对重复行的处理方式。

#### 检查分区规则和稀疏主键

- 用 `SHOW CREATE TABLE` 检查去重表。每个分区列都必须是主键列或 `TIME INDEX` 列。已有规则会保留，主键和时间戳相同的行仍可能落入不同 Region。恢复表结构前请修正不符合要求的 DDL。在分布式集群中，可选择符合要求的列[重新分区](/user-guide/deployments-administration/manage-data/repartition.md)，并检查是否有重复数据。
- 使用稀疏主键的表（包括 Metric Engine 表）在恢复写入前应检查较大的标签集合。新编码遇到第一个会使主键超过 **16 MiB** 的标签就会停止，省略该标签及其后的所有标签。已存储的主键保留原有标签。后续写入同一时间序列时，可能生成不同的主键。Metric Engine 在截断前用全部标签计算 `__tsid`。如果两条序列仅在被省略的标签上有差异，它们的主键仍然不同，但查询结果中的标签看起来完全相同。请在上游缩减过大的标签。超过上限的预编码主键会被拒绝。

#### 更新客户端和探针

- 升级前，将 [Metasrv Admin API](/contributor-guide/metasrv/admin-api.md) 请求从 gRPC 端口（默认 `3002`）迁到 HTTP 端口（默认 `4000`）。健康检查、leader、节点租约（node-lease）和心跳探针请改用 `GET`。若 Metasrv 配置了 `user_provider`，还需提供具有管理权限的凭据。
- 仅当客户端依赖 `/admin/health`、`/admin/leader` 或 `/admin/heartbeat/help` 原有的文本响应时，才指定 `Accept: text/plain`。如需 JSON 响应，请省略该请求头或指定 `application/json`。
- 滚动升级期间，始终向 leader 发送维护模式变更请求。将 `GET /admin/maintenance?enable=true` 或 `?enable=false` 改为 `POST /admin/maintenance/enable` 或 `POST /admin/maintenance/disable`。HTTP 端口上的 `GET` 只查询当前状态。v1.3.2 的 follower 可能会切换维护模式并返回 HTTP `200`，请在 leader 上确认实际状态。只有已限制由 leader 切换维护模式、但尚未引入 `503` 响应的版本，才会在 follower 上以 HTTP `500` 拒绝这类请求。
- 升级后的 follower 对仅限 leader 处理的请求返回 HTTP `503` 和错误码 `1012`，请改用 leader 的 HTTP 地址重试。如果同一 Datanode 已有 Drain 在运行，再次发起 Drain 会返回 HTTP `500` 和错误码 `1006`，这种情况无需改向其他 Metasrv 重试。
- 如果使用自定义 `UserProvider`，请在使用 `GET /v1/dashboards`、`GET /v1/users/current` 等 catalog 级接口前实现 `authorize_catalog`。该方法默认拒绝访问，接口仍会检查具体资源的权限。启用权限检查器后，`SELECT * FROM information_schema.tables` 等元数据查询会按调用者的权限过滤返回的行。盘点或迁移时，请使用能看到所有目标对象的账号。
- 检查使用 PostgreSQL 扩展协议 Describe 的客户端。返回的列名现在与执行结果一致。`SHOW CREATE TABLE` 返回 `Table` 和 `Create Table`。[`SHOW VARIABLES`](/reference/sql/show.md#show-variables) 保留 `query.parallelism` 等查询选项的原始拼写，其他变量名则转为大写，例如 `time_zone` 返回 `TIME_ZONE`。企业版的 `SHOW TRIGGERS` 返回 `Triggers`。
- 对照 [Prometheus 映射规则](/user-guide/ingest-data/for-observability/opentelemetry-metrics.md#兼容-prometheus)检查旧版 OTLP 指标名称和表结构。更新查询及仪表盘，表结构冲突时可改写到新的目标库。`otlp_metric_compat` 不再切换转换模式，已有数据保持不变。
- 检查非 UTC 会话的 `RANGE ... ALIGN` 查询。默认对齐原点改为会话时区的 1970 年 1 月 1 日零点。如需固定原点，请显式指定 `TO` 并重新计算受影响的聚合结果。
- 查询合法但没有状态记录的 Procedure ID 时，错误码由 `1004` 改为 `1013`（`ResourceNotFound`）。Metasrv 的 `GET /admin/procedure/status` 返回 HTTP `404`，gRPC 返回 `NotFound`，PostgreSQL 客户端收到 SQLSTATE `42704`，MySQL 客户端收到 `ER_UNKNOWN_ERROR`。格式不合法的 ID 仍返回 `1004`。请更新依赖 `1004` 判断的客户端。滚动升级期间，在旧版本 Frontend 上执行 `ADMIN procedure_state` 遇到这种情况会显示 `Internal error: 1003`。
- `count(DISTINCT 1)` 现在返回 `1`，没有匹配的行时返回 `0`。旧版本返回不同时间戳的数量。如需统计不同时间戳的数量，请使用 `count(DISTINCT *)`，并重新创建包含该表达式的已有视图。
- 检查 MySQL 和 PostgreSQL 预处理语句的参数类型。目标类型无法表示的值（例如向 `INT` 列传入 `2.7`）现在会被拒绝，旧版本则会截断。
- 为写入客户端配置 HTTP `503` 重试。写入已关闭、已迁移或尚未打开的 Region 时，旧版本返回 `400`；写入时无法连接 Datanode 或 Metasrv，旧版本返回 `500`。现在这两种情况都返回 `503`。对 append-only 表重试写入可能产生重复行。
- Prometheus Remote Write 现在将值为空的标签视为不存在。如果发送端会写入这类标签，新数据中对应的列为 `NULL` 而不是 `''`，并形成新的时间序列。请调整 `zone = ''` 等 SQL 过滤条件，使其同时覆盖 `NULL`。`rate` 和 `increase` 会漏掉跨越升级时刻的增量。

#### 检查启动条件和内存预算

- 检查 Datanode 和 Standalone 上每个远程存储提供方的权限。若无法访问 `.greptime_probe/` 下的对象，新的[启动探测](/user-guide/deployments-administration/configuration/storage.md)可能阻止服务启动。
- 删除 Frontend 和 Standalone 的顶层配置项 `experimental_metric_export`。如需启用实验性导出，请在每条 [`COPY DATABASE ... TO`](/reference/sql/copy.md#copy-database) 语句的 `WITH` 选项中指定 `experimental_metric_export='true'`。使用 `export-v2 create` 导出 packed 快照时，请指定 [`--pack-metric-data`](./disaster-recovery/export-import-v2.md#使用-metric-packed-快照)。
- 移除 `mysql.runtime_size` 和 `postgres.runtime_size`。遇到未知的 TOML 配置项时，服务默认会记录 `ERROR` 级别的日志并忽略该配置项。启用 `--strict` 后，服务会拒绝启动。使用 Kafka WAL 时，请移除 `wal.create_index` 和 `wal.dump_index_interval`。如果此前启用了索引，回放时的读取量可能增加，已有索引文件会保留。
- `region_engine.mito.scan_memory_limit` 默认值从 `25%` 提高到 `30%`。启用限制后，无论是否显式指定，都会预留 15% 给预读。请核对[扫描内存](/user-guide/deployments-administration/configuration/region-engine.md#扫描内存计量)，并为查询和缓存留出空间。加载中的数据和读取方仍在使用的结果现在也计入缓存预算。如果 `range_result_cache_size` 较小，并发范围扫描可能更频繁地绕过缓存。
- 从 `[region_engine.mito]` 中移除失效的配置项，包括 `scan_parallelism`、`experimental_series_scan_v2`、`experimental_enable_series_index`、`experimental_enable_range_index`、`experimental_series_index_max_size`、`experimental_series_index_bucket_width`、`experimental_manifest_keep_removed_file_count` 和 `experimental_manifest_keep_removed_file_ttl`。
- 符合条件的标量 `COUNT` 查询默认使用 SST 元数据计数。如需关闭，请设置 `region_engine.mito.experimental_metadata_aggr = false`。
- 如果配置了 `max_in_flight_write_bytes`，请重新测试写入峰值。解码缓冲区和数据转换的预估内存现在也计入配额。如果写入被拒绝，请减小批次或降低并发。
- 监控 Compaction 失败。输入的数据文件缺失时，Compaction 现在会失败，旧版本则会跳过该文件。请从备份中恢复缺失的对象。
- 如果启用了 Region Failover，`failure_detector.min_std_deviation` 不能小于 `1ms`，否则 Metasrv 无法启动。
- 如果使用早于 v0.6.0 的 GreptimeDB Operator，请在每个 Metasrv 上设置环境变量 `GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE=true`。这些版本的 Operator 会向 gRPC 端口发送维护模式请求。

#### 指标 exemplar 存储

如果此前使用的是尚未引入分协议开关的早期 v1.4 Nightly，并且已在存储 exemplar，升级时请按写入协议调整每个 Frontend 或 Standalone 实例的[协议选项](/user-guide/deployments-administration/configuration/protocols.md)，以继续存储新的 exemplar。

- 对于 Prometheus Remote Write，设置 `prom_store.store_exemplars = true`。
- 对于 OTLP 指标，设置 `otlp.store_exemplars = true`。

这两个选项均默认为 `false`，存储新的 exemplar 还要求 `prom_store.with_metric_engine = true`。
已存储的 exemplar 仍可查询。

### 升级到 v1.3.2

以下变更详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#升级到-v132)：

- <AnchorAlias id="检查客户端和导入任务" />[检查客户端和导入任务](/user-guide/deployments-administration/upgrade/v1-3.md#检查客户端和导入任务)
- <AnchorAlias id="检查已有数据和集群版本" />[检查已有数据和集群版本](/user-guide/deployments-administration/upgrade/v1-3.md#检查已有数据和集群版本)

### 升级到 v1.3.1

以下变更详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#升级到-v131)：

- <AnchorAlias id="otlp-日志表" />[OTLP 日志表](/user-guide/deployments-administration/upgrade/v1-3.md#otlp-日志表)
- <AnchorAlias id="prometheus-remote-read" />[Prometheus Remote Read](/user-guide/deployments-administration/upgrade/v1-3.md#prometheus-remote-read)
- <AnchorAlias id="数据库选择和管理权限" />[数据库选择和管理权限](/user-guide/deployments-administration/upgrade/v1-3.md#数据库选择和管理权限)
- <AnchorAlias id="json-日志解析" />[JSON 日志解析](/user-guide/deployments-administration/upgrade/v1-3.md#json-日志解析)
- <AnchorAlias id="分布式部署和写入重试" />[分布式部署和写入重试](/user-guide/deployments-administration/upgrade/v1-3.md#分布式部署和写入重试)
- <AnchorAlias id="手动配置的-sparse-主键" />[手动配置的 sparse 主键](/user-guide/deployments-administration/upgrade/v1-3.md#手动配置的-sparse-主键)
- <AnchorAlias id="凭据脱敏" />[凭据脱敏](/user-guide/deployments-administration/upgrade/v1-3.md#凭据脱敏)

### 从 v1.2 升级到 v1.3

以下变更详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#从-v12-升级到-v13)：

- <AnchorAlias id="集群升级和回滚顺序" />[集群升级和回滚顺序](/user-guide/deployments-administration/upgrade/v1-3.md#集群升级和回滚顺序)
- <AnchorAlias id="查询和客户端兼容性" />[查询和客户端兼容性](/user-guide/deployments-administration/upgrade/v1-3.md#查询和客户端兼容性)
- <AnchorAlias id="prometheus-http-api-样本字符串" />[Prometheus HTTP API 样本字符串](/user-guide/deployments-administration/upgrade/v1-3.md#prometheus-http-api-样本字符串)
- <AnchorAlias id="otlp-增量指标和保留的-temporality-标签" />[OTLP 增量指标和保留的 temporality 标签](/user-guide/deployments-administration/upgrade/v1-3.md#otlp-增量指标和保留的-temporality-标签)
- <AnchorAlias id="分区列的类型变更" />[分区列的类型变更](/user-guide/deployments-administration/upgrade/v1-3.md#分区列的类型变更)
- <AnchorAlias id="写入请求和-json2" />[写入请求和 JSON2](/user-guide/deployments-administration/upgrade/v1-3.md#写入请求和-json2)
- <AnchorAlias id="flow-镜像写入限制" />[Flow 镜像写入限制](/user-guide/deployments-administration/upgrade/v1-3.md#flow-镜像写入限制)
- <AnchorAlias id="配置和索引" />[配置和索引](/user-guide/deployments-administration/upgrade/v1-3.md#配置和索引)
- <AnchorAlias id="uddsketch-状态兼容性" />[UDDSketch 状态兼容性](/user-guide/deployments-administration/upgrade/v1-3.md#uddsketch-状态兼容性)
- <AnchorAlias id="vrl-默认禁用主机访问" />[VRL 默认禁用主机访问](/user-guide/deployments-administration/upgrade/v1-3.md#vrl-默认禁用主机访问)
- <AnchorAlias id="扫描内存计量变更" />[扫描内存计量变更](/user-guide/deployments-administration/upgrade/v1-3.md#扫描内存计量变更)

### 从 v1.0 或 v1.1 升级到 v1.2

以下变更详见[升级到 v1.1 或 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#从-v10-或-v11-升级到-v12)：

- <AnchorAlias id="移除-promql-holt_winters" />[移除 PromQL `holt_winters`](/user-guide/deployments-administration/upgrade/v1-2.md#移除-promql-holt_winters)
- <AnchorAlias id="拒绝-fillfill_left-和-fill_right-promql-修饰符" />[拒绝 `fill`、`fill_left` 和 `fill_right` PromQL 修饰符](/user-guide/deployments-administration/upgrade/v1-2.md#拒绝-fillfill_left-和-fill_right-promql-修饰符)
- <AnchorAlias id="pipeline-整数缩窄现在遵循-on_failure" />[Pipeline 整数缩窄现在遵循 `on_failure`](/user-guide/deployments-administration/upgrade/v1-2.md#pipeline-整数缩窄现在遵循-on_failure)
- <AnchorAlias id="本地-sql-文件访问现在受沙箱限制" />[本地 SQL 文件访问现在受沙箱限制](/user-guide/deployments-administration/upgrade/v1-2.md#本地-sql-文件访问现在受沙箱限制)
- <AnchorAlias id="移除-sparse_primary_key_encoding-配置" />[移除 `sparse_primary_key_encoding` 配置](/user-guide/deployments-administration/upgrade/v1-2.md#移除-sparse_primary_key_encoding-配置)

### 从 v1.0.x 升级到 v1.1.4

以下变更详见[升级到 v1.1 或 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#从-v10x-升级到-v114)：

- <AnchorAlias id="oss-凭证优先级" />[OSS 凭证优先级](/user-guide/deployments-administration/upgrade/v1-2.md#oss-凭证优先级)

### 从 v0.17 升级到 v1.0

以下变更详见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#从-v017-升级到-v10)：

- <AnchorAlias id="移除-jaeger-http-header" />[移除 Jaeger HTTP Header](/user-guide/deployments-administration/upgrade/v1-0.md#移除-jaeger-http-header)
- <AnchorAlias id="metric-engine-默认启用稀疏主键编码" />[Metric Engine 默认启用稀疏主键编码](/user-guide/deployments-administration/upgrade/v1-0.md#metric-engine-默认启用稀疏主键编码)
- <AnchorAlias id="greptime_identity-pipeline-json-行为变更" />[`greptime_identity` Pipeline JSON 行为变更](/user-guide/deployments-administration/upgrade/v1-0.md#greptime_identity-pipeline-json-行为变更)
- <AnchorAlias id="metric-engine-tsid-生成算法变更" />[Metric Engine TSID 生成算法变更](/user-guide/deployments-administration/upgrade/v1-0.md#metric-engine-tsid-生成算法变更)

### 从 v0.16 升级到 v1.0

v1.0 和 v0.17.0 的变更都需要检查，见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#从-v016-升级到-v10)。

### v0.17.0 破坏性变更

以下变更详见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#v0170-破坏性变更)：

- <AnchorAlias id="有序集聚合函数" />[有序集聚合函数](/user-guide/deployments-administration/upgrade/v1-0.md#有序集聚合函数)
- <AnchorAlias id="mysql-协议注释样式" />[MySQL 协议注释样式](/user-guide/deployments-administration/upgrade/v1-0.md#mysql-协议注释样式)

<AnchorAlias id="v100-beta3" />

<AnchorAlias id="缓存配置改进" />

<AnchorAlias id="v100-beta2" />

<AnchorAlias id="改进的数据库兼容性" />

## v1.0 的其他变更（非破坏性）

v1.0 beta 版本中的缓存选项和兼容性变更，见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#v10-的其他变更非破坏性)。

## 将升级对业务带来的影响最小化

在升级 GreptimeDB 之前，请全面备份数据以防止潜在的数据丢失。此备份作为升级过程中出现任何问题时的安全保障。

### 最佳实践

#### 滚动升级

在 Kubernetes 上采用[滚动升级](https://kubernetes.io/docs/tutorials/kubernetes-basics/update/update-intro/)策略逐步更替 GreptimeDB 实例。该方案通过新旧实例渐进式替换，在确保服务持续可用的前提下实现零停机升级。

#### 自动重试

建议在客户端配置具备指数退避特性的自动重试策略，可有效规避升级过程中的瞬时服务不可用问题。

#### 暂停写操作

对于允许短暂维护的业务场景，可在升级窗口期暂时停止写入操作，此方案能最大限度保障数据一致性。

#### 双写

实施新旧版本双写机制，待新版本验证通过后逐步切换流量。该方案既能确保数据一致性校验，又可实现读流量灰度迁移。

## 升级检查清单

在升级到目标版本之前，请完成以下检查清单：

<AnchorAlias id="配置更新" />

<AnchorAlias id="代码更新" />

<AnchorAlias id="metric-engine-用户的特别考虑" />

### 升级前

- [ ] 查看与你的升级路径相关的所有破坏性变更
- [ ] **备份所有数据和配置**
- [ ] 完成升级路径上各版本的检查清单：[v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#检查清单)、[v1.1 和 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#检查清单)、[v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#检查清单)

### 测试与部署

- [ ] 在非生产环境中测试升级
- [ ] 验证查询结果
- [ ] 规划滚动升级或维护窗口
- [ ] 准备回滚计划以防出现问题
- [ ] 升级后监控系统行为
