---
keywords: [trace, distributed tracing, opentelemetry, jaeger, wide events, observability]
description: 介绍 GreptimeDB 中的 Trace 数据支持
---

# Traces

GreptimeDB 通过 OTLP/HTTP 接收 OpenTelemetry Trace，并支持用 SQL 和 Jaeger 查询接口查询。Trace 与指标、日志共用同一个引擎，可以在一条 SQL 中关联查询。

- [写入与查询](./read-write.md)
- [GreptimeDB 中的 Trace 数据建模](./data-model.md)
- [扩展 Trace 数据](./extend-trace.md)

## 查询 Trace

- [GreptimeDB Dashboard](/getting-started/installation/greptimedb-dashboard.md#traces-query)：在内置 Dashboard 中使用构建器或代码编辑器搜索 Trace 并查看 Span 记录。
- [写入与查询](./read-write.md#query)：Jaeger 兼容 API 与 SQL 查询接口。
