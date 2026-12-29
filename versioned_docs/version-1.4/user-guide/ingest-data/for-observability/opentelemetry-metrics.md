---
keywords: [OpenTelemetry, OTLP, metrics, Prometheus, data model, delta temporality, exponential histogram, partial success]
description: How GreptimeDB maps OTLP metrics to tables, including name translation, attribute selection, delta temporality, and partial success.
---

# OTLP Metrics Data Model

To send metrics, see [OTLP metrics ingestion](/user-guide/ingest-data/for-observability/opentelemetry.md#metrics).

## Prometheus Compatibility

GreptimeDB always uses the Prometheus-compatible format for OTLP metrics ingestion.
You can query these metrics using PromQL.

:::warning Upgrading from the legacy OTLP format
The legacy conversion path has been removed. The `otlp_metric_compat` table option
is still accepted as metadata, but no longer selects an ingestion format.
Existing data is not rewritten. New writes use the name translation, attribute
selection, and data model described below, which can change destination table
names and schemas. Before upgrading, check your exporters, existing tables, and
queries against these mappings. Separating requests or setting
`otlp_metric_compat='legacy'` does not restore the old behavior.
:::

GreptimeDB pre-processes the incoming data before persisting them, including:
1. Converting the metric names(table names) and the label names to the Prometheus style(e.g: replace `.` with `_`). By default, GreptimeDB also adds Prometheus-style suffixes based on the metric unit and type. See [here](https://opentelemetry.io/docs/specs/otel/compatibility/prometheus_and_openmetrics/#metric-metadata-1) for details.

   Here are some examples of the conversion:

   | OTLP Metric / Attribute | OTLP Type / Unit | Prometheus Equivalent |
   | :--- | :--- | :--- |
   | `cache.hit_ratio` | Gauge / `1` | `cache_hit_ratio` |
   | `memory.usage` | Gauge / `By` | `memory_usage_bytes` |
   | `queue.length` | Gauge / `{item}` | `queue_length` |
   | `http.server.request.duration` | Histogram / `s` | `http_server_request_duration_seconds` |
   | `rpc.server.duration` | Histogram / `ms` | `rpc_server_duration_milliseconds` |
   | `http.client.request.size` | Sum (Monotonic) / `By` | `http_client_request_size_bytes_total` |
   | `system.network.io` | Sum (Monotonic) / `By` | `system_network_io_bytes_total` |
   | `http.status_code` (Attribute) | - | `http_status_code` |
   | `service.name` (Attribute) | - | `service_name` |

2. Discarding some resource attributes and all scope attributes by default. The kept resource attributes name list can be found [here](https://prometheus.io/docs/guides/opentelemetry/#promoting-resource-attributes). This behavior is configurable.

OTLP `Sum`, `Histogram`, and `ExponentialHistogram` metrics can have delta temporality.
GreptimeDB stores their raw interval values with the tag
`otlp_aggregation_temporality="delta"`, without accumulating values across points
or requests. This tag separates delta and cumulative series in the same table.
See [here](https://grafana.com/blog/2023/09/26/opentelemetry-metrics-a-guide-to-delta-vs.-cumulative-temporality-trade-offs/) for some context.

You can set the HTTP headers to configure the pre-processing behaviors. Here are the options:
1. `x-greptime-otlp-metric-promote-all-resource-attrs`: Persist all resource attributes. Default to `false`.
2. `x-greptime-otlp-metric-promote-resource-attrs`: Names of the resource attributes to keep in addition to the default list, joined with `;`. Applies when not all resource attributes are persisted.
3. `x-greptime-otlp-metric-ignore-resource-attrs`: If persisting all resource attributes, the attribute name list to be ignored. Use `;` to join the name list.
4. `x-greptime-otlp-metric-promote-scope-attrs`: Whether to persist the scope attributes. Default to `false`.
5. `x-greptime-otlp-metric-translation-strategy`: How to translate OTLP metric names(table names) and label names(tag columns) before persisting them. Default to `UnderscoreEscapingWithSuffixes`.

The `x-greptime-otlp-metric-translation-strategy` header accepts the following values:

| Value | Metric name behavior | Label name behavior | Original names | Translated names |
| :--- | :--- | :--- | :--- | :--- |
| `UnderscoreEscapingWithSuffixes` | Convert unsupported characters to `_`, and add Prometheus-style unit/type suffixes. | Convert unsupported characters to `_`. | Metric: `http.server.request-duration_total` (monotonic sum, unit `ms`)<br />Label: `_http.status-code` | Metric: `http_server_request_duration_milliseconds_total`<br />Label: `key_http_status_code` |
| `UnderscoreEscapingWithoutSuffixes` | Convert unsupported characters to `_`, but do not add unit/type suffixes. | Convert unsupported characters to `_`. | Metric: `http.server.request-duration_total` (monotonic sum, unit `ms`)<br />Label: `_http.status-code` | Metric: `http_server_request_duration_total`<br />Label: `key_http_status_code` |
| `NoUTF8EscapingWithSuffixes` | Keep the original metric name characters, and add Prometheus-style unit/type suffixes. | Keep the original label name characters. | Metric: `http.server.request-duration_total` (monotonic sum, unit `ms`)<br />Label: `_http.status-code` | Metric: `http.server.request-duration_milliseconds_total`<br />Label: `_http.status-code` |
| `NoTranslation` | Keep the original metric name without adding suffixes. | Keep the original label name characters. | Metric: `http.server.request-duration_total` (monotonic sum, unit `ms`)<br />Label: `_http.status-code` | Metric: `http.server.request-duration_total`<br />Label: `_http.status-code` |

The header value is case-sensitive. Invalid values are rejected with a `400 Bad Request` response.
See [OTel specs](https://opentelemetry.io/docs/specs/otel/metrics/sdk_exporters/prometheus/#translation-strategy) and [Prometheus docs](https://prometheus.io/docs/guides/opentelemetry/#utf-8) for more details.

## Data Model

The Prometheus-compatible OTLP metrics data model is mapped to the GreptimeDB data model according to the following rules:

- The name of the Metric will be used as the name of the GreptimeDB table, and the table will be automatically created if it does not exist.
- Only selected resource attributes are kept by default. See above for details and configuration options. Attributes are used as tag columns in the GreptimeDB table.
- The `service.name` and `service.instance.id` resource attributes are also written as the `job` and `instance` labels. When `service.namespace` is nonempty, `job` is `<service.namespace>/<service.name>`; otherwise, `job` is the value of `service.name`. A resource without `service.name` gets no `job` label, and a resource without `service.instance.id` gets no `instance` label.
- You can refer to the [Prometheus Data Model](./prometheus.md#data-model) for other details.
- Explicit `Histogram` points are represented as `_bucket`, `_sum`, and `_count`
  series. Bucket counts are prefix-summed within each point, including delta points.
  The `_sum` series is emitted only when the point includes a sum.
- `Summary` quantiles are stored as rows with a `quantile` tag and a
  `greptime_value` field, with separate `_sum` and `_count` series.
- Cumulative and delta `ExponentialHistogram` metrics are supported by default via OTLP/HTTP.
  Each point is stored as a native histogram in a Struct field named
  `greptime_native_histogram` by default, rather than separate `_bucket`, `_sum`, and
  `_count` series. Unspecified or unrecognized temporality is rejected.

OTel Arrow does not support exponential histograms because its wire format omits
`zero_threshold`.

With the metric engine enabled, incoming timestamps are aligned to the destination
table's time-index precision. New logical tables inherit the physical table's
precision; automatically created physical tables use milliseconds by default. Without the
metric engine, OTLP metrics use millisecond timestamps.

## Delta Metric Compatibility

Since v1.3.0, OTLP ingestion reserves `otlp_aggregation_temporality`. GreptimeDB
checks attribute names selected for storage after translation and scope prefixing.
Default translation turns the data-point attribute `otlp.aggregation.temporality`
into this name. GreptimeDB rejects affected points, even for cumulative metrics
or gauges.
Rename or remove conflicting attributes before ingestion.

For fixed schemas, check with `SHOW CREATE TABLE` that the primary key includes
`otlp_aggregation_temporality` as a nullable `STRING` tag. `Sum` and explicit
`Histogram` points with cumulative or unspecified temporality omit the tag, so
it must allow `NULL`.
With automatic column addition disabled, delta writes fail if the tag is missing.
Automatic table creation or column addition can supply it when delta data arrives;
upgrading alone does not.

If existing float series already use `otlp_aggregation_temporality="delta"` for
another purpose, `rate()` and `increase()` interpret those samples as raw deltas,
including historical and non-OTLP data. Changing future writes does not repair
stored labels.

## Query Delta Exponential Histograms

Each delta exponential histogram stores one interval's count, sum, and buckets.
Use `sum_over_time` to combine intervals, and divide by the query range duration in
seconds for a per-second histogram. For a metric stored as `request_duration`:

```promql
sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m])
sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m]) / 180
histogram_count(sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m]))
histogram_sum(sum_over_time(request_duration{otlp_aggregation_temporality="delta"}[3m]))
```

The range selects samples by their end timestamp, excluding the left boundary and
including the right boundary. Each selected sample contributes its entire
interval, even if its start precedes the range. For example, counts of `10`, `20`,
and `15` ending at seconds `60`, `120`, and `180` give a count of `45` over `[3m]`
at second `180`, or `0.25` observations per second after division by `180`.
Missing intervals do not shorten the divisor. A single sample contributes its
full value; an empty window returns no sample. There is no prorating or
extrapolation.

Do not use native-histogram `rate()` or `increase()` for raw delta histograms:
these functions retain counter semantics regardless of the temporality tag.
For delta `Sum` and explicit `Histogram` float series carrying this tag,
GreptimeDB's `increase()` sums interval values and `rate()` divides that sum by
the range duration.

Under default storage settings, points with the same table, tags, and stored
timestamp replace the previous value; their buckets are not added together.
Timestamp alignment can make distinct endpoints share a stored timestamp.
The interval start is not part of the key.

Upgrade all ingestion frontends before enabling delta exponential histogram senders.

## Partial Success

Point-level conversion and schema errors reject the affected source data points
while allowing valid points in the same OTLP/HTTP request to be ingested. This
applies to gauges, sums, explicit histograms, summaries, and exponential histograms.
If a point produces multiple rows or series, such as `_bucket`, `_sum`, and
`_count`, a validation failure in any output rejects all outputs of that point.
Conflicting new column definitions reject all points contributing to the conflict,
including conflicts between logical tables sharing a physical metric table.

Requests with both accepted and rejected points return HTTP `200` with
`partial_success.rejected_data_points` and an error message. The count is the number
of rejected source points, not generated rows. Requests with only rejected points
return HTTP `400` with an `InvalidArgument` error. Authentication, authorization,
and storage failures can still fail the request as a whole.
