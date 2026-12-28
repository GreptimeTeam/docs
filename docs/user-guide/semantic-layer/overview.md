---
keywords: [semantic layer, table semantics, semantic graph, entities, relationships, observability metadata]
description: Overview of the GreptimeDB semantic layer — table semantic options and the derived entity graph.
---

# Semantic Layer

:::warning
The semantic layer is experimental and may change in future releases. Table options, table names, and column names described in this section are not covered by compatibility guarantees yet. Tables without semantic metadata keep working unchanged; the layer is optional and additive.
:::

The semantic layer describes what GreptimeDB stores in terms machine consumers can read. It has two parts, both queried with ordinary SQL. See [Semantic Layer](/user-guide/concepts/semantic-layer.md) in Concepts for the background.

**[Table semantics](./table-semantics.md).** `greptime.semantic.*` table options record the telemetry signal a table holds, the ingestion source that wrote it, and signal-specific metadata such as a metric's instrument type and unit. Supported ingestion paths set them at table creation; you can also set them in DDL. [`information_schema.table_semantics`](/reference/sql/information-schema/table-semantics.md) lists every table that carries them.

**[Semantic graph](./semantic-graph.md).** `greptime_private.semantic_entities` and `greptime_private.semantic_relationships` expose the entities the telemetry describes and the relationships between them. Both are derived when you query them, from the entity declarations tables carry and from the built-in conventions. Nothing is materialized except hand-declared edges. [Declaring entities and relationships](./declaring-entities.md) covers what reaches the graph without configuration and how to declare the rest.

## What works without configuration

| Data | What you get |
| --- | --- |
| OTLP traces | Table semantics on the trace table; `service`, `service.instance`, `host`, `container`, `k8s.pod`, `k8s.node`, `k8s.container` entities; `calls` edges with RED metrics between services |
| OTLP metrics and logs | Table semantics on each table |
| Prometheus remote write | Table semantics on each table; entities and containment edges from whitelisted kube-state-metrics and `target_info` descriptor metrics |
| InfluxDB, OpenTSDB, Loki, Elasticsearch | Table semantics on each table |

Everything else needs a declaration on the tables you want in the graph.

## How the graph is derived

The graph tables are computed, not stored. Scanning them enumerates the entity declarations, builds a query plan per declaring table, and executes it against the telemetry already stored. Only hand-declared edges are persisted, in `greptime_private.semantic_relationships_declared`.

```mermaid
flowchart TB
    subgraph SRC["Your telemetry tables"]
        direction LR
        T1["otel_traces<br/>declared at ingestion"]
        T2["kube_pod_info<br/>built-in convention"]
        T3["app_metrics<br/>declared in DDL"]
    end

    DECL["semantic_relationships_declared<br/>stored, you write it"]
    DER["Derivation, at query time<br/>runs as the caller,<br/>bounded by the observed_at window"]
    RES["Latest revision as of the window end,<br/>validity filtered,<br/>time columns recomputed"]

    subgraph OUT["Computed, read-only"]
        direction LR
        E["semantic_entities"]
        R["semantic_relationships"]
    end

    SRC --> DER
    DECL --> RES
    DER --> E
    DER --> R
    RES --> R
```

This follows from GreptimeDB storing metrics, logs, and traces in one engine: the service call graph is a self-join over trace tables, and correlating an entity with its telemetry is a join over tables in the same database. Neither needs a second store.

Three consequences follow:

- An entity appears the moment its first row lands. There is no ingestion-time indexing step, no materialization lag, and no second copy of the data to reconcile.
- Derivation runs with the querying user's permissions. A source table the caller cannot read is excluded from the result rather than widening their access.
- Every scan does real work over the source tables, bounded by the queried time window. A query with no `observed_at` predicate at all falls back to the last hour; one whose predicate has no usable lower bound is rejected rather than scanning all history.

Edges are time-ranged facts rather than current state. A derived edge covers a 60-second window, so "the topology now" is a query over the recent windows, and an entity or edge that stopped producing telemetry stops appearing without an expiry mechanism. A hand-declared edge instead covers the validity period you gave it, and is stored until you retire it or its retention expires.

## Reading the results

- RED metrics on `calls` edges describe the span pairs actually observed. Under trace sampling, counts understate real traffic, and error rates are representative only if sampling is unbiased with respect to status and latency.
- The graph is only as connected as the identity values that tables share. Two tables that name the same service with different values produce two nodes. This happens by default when `service.namespace` is set: traces yield the bare service name and Prometheus-style descriptors yield `<namespace>/<name>`.
- `semantic_entities` returns one row per contributing table per window. Consumers deduplicate with `SELECT DISTINCT entity_type, entity_id`.
- Read-time derivation over very large trace tables costs more on every scan than a materialized topology would.
