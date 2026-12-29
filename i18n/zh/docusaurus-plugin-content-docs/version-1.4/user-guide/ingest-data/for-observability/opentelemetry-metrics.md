---
keywords: [OpenTelemetry, OTLP, 指标, Prometheus, 数据模型, 增量指标, 指数直方图, 部分成功]
description: GreptimeDB 如何将 OTLP 指标映射到表，包括名称转换、属性筛选、增量指标和部分成功。
---

# OTLP 指标数据模型

发送指标的方法见 [OTLP 指标写入](/user-guide/ingest-data/for-observability/opentelemetry.md#metrics)。

## 兼容 Prometheus

GreptimeDB 始终使用 Prometheus 兼容格式写入 OTLP 指标。
你可以使用 PromQL 查询这些指标。

:::warning 从旧版 OTLP 格式升级
旧版转换路径已移除。`otlp_metric_compat` 表选项仍可作为元数据保留，但不再决定写入格式。
已有数据不会被重写。新的写入使用下文所述的名称转换、属性筛选和数据模型，
目标表名和表结构可能因此发生变化。升级前，请根据这些映射检查 exporter、已有表和查询。
拆分请求或设置 `otlp_metric_compat='legacy'` 均无法恢复旧行为。
:::

GreptimeDB 会首先对数据进行预处理，包括：
1. 将指标名（表名）和标签名转换成 Prometheus 风格的命名（例如：将 `.` 替换为 `_`）。默认情况下，GreptimeDB 还会根据指标单位和类型添加 Prometheus 风格的后缀。具体信息请参考[这里](https://opentelemetry.io/docs/specs/otel/compatibility/prometheus_and_openmetrics/#metric-metadata-1)

   以下是一些转换示例：

   | OTLP 指标 / 属性 | OTLP 类型 / 单位 | Prometheus 等效名称 |
   | :--- | :--- | :--- |
   | `cache.hit_ratio` | Gauge / `1` | `cache_hit_ratio` |
   | `memory.usage` | Gauge / `By` | `memory_usage_bytes` |
   | `queue.length` | Gauge / `{item}` | `queue_length` |
   | `http.server.request.duration` | Histogram / `s` | `http_server_request_duration_seconds` |
   | `rpc.server.duration` | Histogram / `ms` | `rpc_server_duration_milliseconds` |
   | `http.client.request.size` | Sum (Monotonic) / `By` | `http_client_request_size_bytes_total` |
   | `system.network.io` | Sum (Monotonic) / `By` | `system_network_io_bytes_total` |
   | `http.status_code` (属性) | - | `http_status_code` |
   | `service.name` (属性) | - | `service_name` |

2. 默认丢弃一些 resource 属性和全部的 scope 属性。默认保存的 resource 属性列表可以参考[这里](https://prometheus.io/docs/guides/opentelemetry/#promoting-resource-attributes)。你可以通过配置项对这个行为进行调整

OTLP 的 `Sum`、`Histogram` 和 `ExponentialHistogram` 指标都可以使用增量时序（delta temporality）。
GreptimeDB 保存原始区间值，并添加 `otlp_aggregation_temporality="delta"` 标签，
不会跨数据点或请求累加。该标签用于区分同一表中的增量序列和累积序列。
参考[这里](https://grafana.com/blog/2023/09/26/opentelemetry-metrics-a-guide-to-delta-vs.-cumulative-temporality-trade-offs/)获取更多背景信息。

你可以通过设置 HTTP 请求头来调整预处理的行为。以下是选项列表：
1. `x-greptime-otlp-metric-promote-all-resource-attrs`: 保存所有 resource 属性。默认是 `false`。
2. `x-greptime-otlp-metric-promote-resource-attrs`: 不保存所有 resource 属性时，除默认列表外还要保存的属性名称列表，用 `;` 连接。
3. `x-greptime-otlp-metric-ignore-resource-attrs`: 保存所有 resource 属性时，需要丢弃的属性名称列表，用 `;` 连接。
4. `x-greptime-otlp-metric-promote-scope-attrs`: 是否保存 scope 属性。默认是 `false`。
5. `x-greptime-otlp-metric-translation-strategy`: 在保存前如何转换 OTLP 指标名（表名）和标签名（tag 列）。默认是 `UnderscoreEscapingWithSuffixes`。

`x-greptime-otlp-metric-translation-strategy` 请求头支持以下取值：

| 取值 | 指标名行为 | 标签名行为 | 原始名称 | 转换后名称 |
| :--- | :--- | :--- | :--- | :--- |
| `UnderscoreEscapingWithSuffixes` | 将不支持的字符转换为 `_`，并添加 Prometheus 风格的单位和类型后缀。 | 将不支持的字符转换为 `_`。 | 指标：`http.server.request-duration_total`（monotonic sum，单位 `ms`）<br />标签：`_http.status-code` | 指标：`http_server_request_duration_milliseconds_total`<br />标签：`key_http_status_code` |
| `UnderscoreEscapingWithoutSuffixes` | 将不支持的字符转换为 `_`，但不添加单位和类型后缀。 | 将不支持的字符转换为 `_`。 | 指标：`http.server.request-duration_total`（monotonic sum，单位 `ms`）<br />标签：`_http.status-code` | 指标：`http_server_request_duration_total`<br />标签：`key_http_status_code` |
| `NoUTF8EscapingWithSuffixes` | 保留指标名中的原始字符，并添加 Prometheus 风格的单位和类型后缀。 | 保留标签名中的原始字符。 | 指标：`http.server.request-duration_total`（monotonic sum，单位 `ms`）<br />标签：`_http.status-code` | 指标：`http.server.request-duration_milliseconds_total`<br />标签：`_http.status-code` |
| `NoTranslation` | 保留原始指标名，并且不添加后缀。 | 保留标签名中的原始字符。 | 指标：`http.server.request-duration_total`（monotonic sum，单位 `ms`）<br />标签：`_http.status-code` | 指标：`http.server.request-duration_total`<br />标签：`_http.status-code` |

请求头取值区分大小写。无效取值会被拒绝，并返回 `400 Bad Request`。
更多信息请参考 [OTel 规范](https://opentelemetry.io/docs/specs/otel/metrics/sdk_exporters/prometheus/#translation-strategy)和 [Prometheus 文档](https://prometheus.io/docs/guides/opentelemetry/#utf-8)。

## 数据模型

兼容 Prometheus 的 OTLP 指标数据模型按照下方的规则被映射到 GreptimeDB 数据模型中：

- Metric 的名称将被作为 GreptimeDB 表的名称，当表不存在时会自动创建。
- 只有特定 resource 属性会被默认保留。详情和配置选项见上一小节。属性在 GreptimeDB 表中会被作为 tag 列。
- resource 属性 `service.name` 和 `service.instance.id` 还会分别写入 `job` 和 `instance` 标签。`service.namespace` 非空时，`job` 的值为 `<service.namespace>/<service.name>`，否则为 `service.name` 的值。resource 中没有 `service.name` 时不写入 `job` 标签，没有 `service.instance.id` 时不写入 `instance` 标签。
- 参考 [Prometheus 数据模型](./prometheus.md#数据模型)了解更多数据模型信息。
- 显式 `Histogram` 数据点存储为 `_bucket`、`_sum` 和 `_count` 序列。
  每个数据点内的桶计数会转换为前缀和，增量数据点也遵循此规则。
  仅当数据点包含 sum 时才生成 `_sum` 序列。
- `Summary` 的分位数存储为带有 `quantile` 标签和 `greptime_value` 字段的行，
  并生成独立的 `_sum` 和 `_count` 序列。
- 默认支持通过 OTLP/HTTP 写入累积（cumulative temporality）和增量（delta temporality）的 `ExponentialHistogram` 指标。
  每个数据点以原生直方图的形式存储在 Struct 字段中，字段名默认为 `greptime_native_histogram`，
  而不是拆分为 `_bucket`、`_sum` 和 `_count` 序列。未指定或无法识别的时序类型会被拒绝。

OTel Arrow 的传输格式缺少 `zero_threshold`，因此不支持指数直方图。

启用 metric engine 时，传入的时间戳会对齐到目标表的时间索引精度。
新建逻辑表继承物理表的精度；自动创建的物理表默认使用毫秒精度。
未启用 metric engine 时，OTLP 指标使用毫秒时间戳。

## 增量指标兼容性

从 v1.3.0 开始，OTLP 写入保留 `otlp_aggregation_temporality` 标签，用于标识增量指标。
需要存储的属性名经过名称转换和 scope 前缀处理后，不得与该标签重名。
例如，默认转换策略会将数据点属性 `otlp.aggregation.temporality` 转换为这个保留名称。
GreptimeDB 会拒绝对应的数据点，累积指标和 gauge 同样受此限制。冲突属性需在写入前重命名或移除。

向固定表结构写入增量指标前，应通过 `SHOW CREATE TABLE` 确认表中存在
`otlp_aggregation_temporality` 列，类型为可空的 `STRING`，且属于主键（tag 列）。
累积或未指定 temporality 的 `Sum` 和显式 `Histogram` 数据点不携带此标签，对应列的值为 `NULL`。

如果表中缺少该列，且禁用了自动添加列，增量指标写入会失败。
自动建表或自动添加列可在写入增量指标时创建该列；仅升级版本不会创建该列。

对于带有 `otlp_aggregation_temporality="delta"` 标签的浮点序列，`rate()` 和 `increase()`
按增量值计算，包括历史数据和通过其他协议写入的数据。
如果已有序列将该标签用于其他含义，需要处理已存储的标签；仅修改后续写入不能消除对历史数据的影响。

## 查询增量指数直方图

每个增量指数直方图保存一个区间内的计数、总和与桶数据。
使用 `sum_over_time` 合并多个区间，再除以查询范围的秒数，即可得到每秒的直方图值。
假设指标存储在 `request_duration` 表中：

```promql
sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m])
sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m]) / 180
histogram_count(sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m]))
histogram_sum(sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m]))
```

查询范围根据数据点的结束时间戳选择样本，左边界不包含、右边界包含。
每个选中的样本贡献整个区间的值，即使区间起点早于查询范围。
例如，在第 `60`、`120`、`180` 秒结束的三个区间计数分别为 `10`、`20`、`15`，
则在第 `180` 秒查询 `[3m]` 范围得到的总计数为 `45`，除以 `180` 后为每秒 `0.25` 次观测。
缺失区间不会缩短分母所用的时长。只有一个样本时使用其完整值，空窗口不返回样本。
不会按区间重叠比例折算，也不会外推。

不要对原始增量直方图使用原生直方图的 `rate()` 或 `increase()`：
无论是否带有时序标签，这两个函数都保留计数器语义。
对于带有该标签的增量 `Sum` 和显式 `Histogram` 浮点序列，
GreptimeDB 的 `increase()` 会对区间值求和，`rate()` 则将该总和除以查询范围的时长。

在默认存储配置下，表名、标签和存储时间戳均相同的数据点会覆盖此前的值，而不会累加桶计数。
时间戳对齐可能使不同的结束时间落在同一个存储时间戳上。区间起点不属于主键。

请先升级所有接收写入的 frontend，再启用发送端的增量指数直方图。

## 部分成功

数据点转换或表结构校验失败时，GreptimeDB 会拒绝受影响的源数据点，
同一 OTLP/HTTP 请求中的有效数据点仍可写入。
此行为适用于 gauge、sum、显式直方图、summary 和指数直方图。
如果一个数据点生成多行或多个序列，例如 `_bucket`、`_sum` 和 `_count`，
任一输出校验失败都会拒绝该数据点的全部输出。
新列定义存在冲突时，所有参与冲突的数据点都会被拒绝，
包括共享同一物理指标表的不同逻辑表之间的冲突。

请求中既有接受的数据点也有拒绝的数据点时，返回 HTTP `200`，
响应包含 `partial_success.rejected_data_points` 和错误信息。
该计数表示被拒绝的源数据点数，而不是生成的行数。
如果请求中只有被拒绝的数据点，则返回 HTTP `400` 和 `InvalidArgument` 错误。
身份认证、权限校验和存储故障仍可能导致整个请求失败。
