---
keywords: [semantic layer, semantic graph, entities, relationships, observability metadata, MCP, AI agents, OpenTelemetry, signal type]
description: Explains the semantic layer — table semantic metadata and the derived entity graph that GreptimeDB exposes to machine consumers.
---

# Semantic Layer

:::warning
The semantic layer is experimental and may change in future releases. Tables without semantic metadata keep working unchanged; the layer is optional and additive.
:::

The semantic layer describes the observability meaning of what GreptimeDB stores, so machine consumers such as LLM agents, alert and dashboard builders, [MCP servers](/user-guide/integrations/mcp.md), and ETL pipelines do not have to infer it from column names. It has two parts:

- **Table semantics** record what a single table represents: the telemetry signal, the ingestion source, and signal-specific metadata such as a metric's unit and instrument type.
- **The semantic graph** records what the telemetry describes: the entities the rows describe (services, hosts, pods, containers, AI agents) and the relationships between them (which service calls which, which pod runs on which node).

The option vocabulary, the graph table schemas, and the queries live in the [Semantic Layer user guide](/user-guide/semantic-layer/overview.md).

## Why it exists

Ingestion protocols carry more than the values in each row. OTLP, for example, declares the unit of a metric and whether a counter is cumulative. Neither is visible in the columns of the table.

Facts that span tables are implicit too. The metrics, spans, and logs of a service are in different tables, and only matching column values show that they describe the same service, or that this service calls another one.

The semantic layer records both. An alert generator can tell a rate from an absolute value, a dashboard builder can choose a chart by signal type, and an agent can go from an alerting service to its dependencies and their telemetry, inside one query engine.

## How it works

Both parts use existing SQL interfaces. Neither adds a protocol or a DDL keyword.

1. **`greptime.semantic.*` table options** store table identity, ingestion metadata, and entity identity alongside options such as `ttl` and `table_data_model`. Supported ingestion paths set them automatically; you can also set them with `CREATE TABLE ... WITH (...)` or `ALTER TABLE ... SET`.
2. **[`information_schema.table_semantics`](/reference/sql/information-schema/table-semantics.md)** is the discovery view for those options and for the entity declarations resolved from them.
3. **`greptime_private.semantic_entities` and `greptime_private.semantic_relationships`** expose the graph as two read-only tables.

## Entities and relationships

An **entity** is a thing the telemetry describes: a service, a service instance, a host, a container, a Kubernetes pod, node, workload, or service, an AI agent, model, or tool. A table declares which entities its rows describe and which columns identify each one. Two tables that name an entity with the same identifying values describe the same entity, so a service reaches the graph from its traces and from its metrics as one node.

A **relationship** is a typed, directed edge between two entities, valid over a time window: `calls`, `runs_on`, `contains`, `part_of`, `depends_on`, `uses`, `invokes`. Every edge records how it was obtained and a confidence value. Call edges also carry the request count, error count, and duration.

<AnchorAlias id="limitations" />

## Derived at read time

GreptimeDB computes the graph from the telemetry it already stores each time you query it, so a new service appears as soon as its first row is written, and no second store is needed. For how the computation works and how to read the results, see the [user guide](/user-guide/semantic-layer/overview.md#how-the-graph-is-derived).

## What it changes for an agent

[Agent RCA Bench](https://rca-bench.greptime.com/) measured the semantic layer as its own interface arm, over the same GreptimeDB tables as the plain SQL and PromQL arm.

On service and dependency faults it was the most accurate of the three interfaces measured: 112 of 120 correct diagnoses with the layer, 106 of 120 on the same tables without it, and 85 of 120 across separate Prometheus, Loki, and Tempo backends. No model was less accurate with the layer on these faults, and four of six were more accurate.

End to end, 14 cases were not enough to separate the two GreptimeDB interfaces. The [report](https://github.com/GreptimeTeam/agent-rca-bench/blob/main/REPORT.md) publishes the measurement protocol and the per-run records.

## Next steps

- **[Semantic Layer user guide](/user-guide/semantic-layer/overview.md)** — the options, the graph tables, and the queries.
- [Declaring entities and relationships](/user-guide/semantic-layer/declaring-entities.md) — what reaches the graph without configuration, and how to declare the rest.
- [`information_schema.table_semantics`](/reference/sql/information-schema/table-semantics.md), [`semantic_entities`](/reference/sql/greptime-private/semantic-entities.md), [`semantic_relationships`](/reference/sql/greptime-private/semantic-relationships.md) — column reference.
