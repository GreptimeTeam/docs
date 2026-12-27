---
keywords: [OpenTelemetry, OTLP, metrics, logs, traces, integration, 'otel-collector', 集成]
description: 与 GreptimeDB 集成 OpenTelemetry Collector 的指南。
---

# OTel Collector

[OpenTelemetry Collector](https://opentelemetry.io/docs/collector/) 提供了一种与供应商无关的 OTEL 实现，用于接收、处理和导出可观测数据。它可以作为数据的中间层，将数据从不同的源发送到 GreptimeDB。
以下是使用 OpenTelemetry Collector 将数据发送到 GreptimeDB 的配置示例，需要 OpenTelemetry Collector v0.144.0 及以上版本。使用更早的版本时，请将 `otlp_http` 改为 `otlphttp`。

```yaml
extensions:
  basicauth/client:
    client_auth:
      username: <your_username>
      password: <your_password>

receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318

exporters:
  otlp_http/traces:
    endpoint: 'http://127.0.0.1:4000/v1/otlp'
    # auth:
    #   authenticator: basicauth/client
    headers:
      # x-greptime-db-name: '<your_db_name>'
      x-greptime-pipeline-name: 'greptime_trace_v2'
    tls:
      insecure: true
  otlp_http/logs:
    endpoint: 'http://127.0.0.1:4000/v1/otlp'
    # auth:
    #   authenticator: basicauth/client
    headers:
      # x-greptime-db-name: '<your_db_name>'
      # x-greptime-log-table-name: '<table_name>'
      # x-greptime-pipeline-name: '<pipeline_name>'
      # x-greptime-pipeline-params: '<key1=value1&key2=value2>'
    tls:
      insecure: true

  otlp_http/metrics:
    endpoint: 'http://127.0.0.1:4000/v1/otlp'
    # auth:
    #   authenticator: basicauth/client
    headers:
      # x-greptime-db-name: '<your_db_name>'
    tls:
      insecure: true

service:
  # extensions: [basicauth/client]
  pipelines:
    traces:
      receivers: [otlp]
      exporters: [otlp_http/traces]
    logs:
      receivers: [otlp]
      exporters: [otlp_http/logs]
    metrics:
      receivers: [otlp]
      exporters: [otlp_http/metrics]
```

如果 `opentelemetry_traces` 是 v1 表，请[将 v2 数据写入新表](/user-guide/traces/read-write.md#existing-v1-trace-tables)。

在上面的配置中，我们定义了一个接收器 `otlp`，它可以接收来自 OpenTelemetry 的数据。我们还定义了三个导出器 `otlp_http/traces`、`otlp_http/logs` 和 `otlp_http/metrics`，它们将数据发送到 GreptimeDB 的 OTLP 路径。

基于 OTLP/HTTP 协议，我们增加了一些 header 用来指定参数，比如 `x-greptime-pipeline-name` 和 `x-greptime-log-table-name`：
* `x-greptime-pipeline-name` 用来指定要使用的 pipeline 名称。写入 traces 数据时，可参考 [Trace 数据模型的版本差异](/user-guide/traces/data-model.md#数据模型版本机制)。
* `x-greptime-pipeline-params` 用来向 pipeline 传入参数。
* `x-greptime-log-table-name` 用来指定数据将要写入 GreptimeDB 的表名。

如果你在 GreptimeDB 设置了[鉴权](/user-guide/deployments-administration/authentication/overview.md)。则需要使用 `basicauth/client` 扩展来处理基本的身份验证。

这里我们强烈建议使用不同的导出器来分别处理 traces、logs 和 metrics 数据，一方面是因为 GreptimeDB 会支持一些特定的 header 来自定义一些处理流程，另一方面也可以做好数据隔离。

关于 OpenTelemetry 协议的更多信息，请阅读[文档](/user-guide/ingest-data/for-observability/opentelemetry.md)。
