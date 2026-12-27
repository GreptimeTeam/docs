---
keywords: [integrations, 数据写入, 可视化, 商业智能, 告警, Grafana, Superset, Metabase, DBeaver, MCP, vmalert]
description: 介绍 GreptimeDB 与数据写入、查询、可视化、告警、商业智能和 AI 工具的集成。
---

# 工具集成

GreptimeDB 可以与常见的数据写入、查询、可视化和告警工具配合使用。
大部分工具通过 GreptimeDB 的 MySQL、PostgreSQL、gRPC、Prometheus、
OpenTelemetry 或 InfluxDB 行协议端点接入。

## 数据采集与流处理

- [Prometheus](/user-guide/ingest-data/for-observability/prometheus.md)、[OpenTelemetry Collector](/user-guide/ingest-data/for-observability/otel-collector.md) 和 [Grafana Alloy](/user-guide/ingest-data/for-observability/alloy.md)
- [Vector](/user-guide/ingest-data/for-observability/vector.md)、[Fluent Bit](/user-guide/ingest-data/for-observability/fluent-bit.md) 和 [Telegraf](/user-guide/ingest-data/for-iot/influxdb-line-protocol.md#telegraf)
- [EMQX](/user-guide/ingest-data/for-iot/emqx.md)：接入 MQTT 消息
- [Kafka](./kafka.md)、[Apache Flink](./flink.md) 和 [Apache Spark](./spark.md)

## 可视化与告警

- [Grafana](./grafana.md)、[Perses](./perses.md) 和 [Coroot](./coroot.md)：可观测性仪表盘
- [Superset](./superset.md)、[Metabase](./metabase.md) 和 [Streamlit](./streamlit.md)：BI 与数据应用
- [vmalert](./vmalert.md)：告警规则和记录规则

## AI 与开发工具

- [MCP Server](./mcp.md)：供 AI 助手查询 GreptimeDB
- [MindsDB](./mindsdb.md)：机器学习
- [DBeaver](./dbeaver.md)：浏览数据和执行 SQL
