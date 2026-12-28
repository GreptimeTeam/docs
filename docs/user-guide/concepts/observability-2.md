---
keywords: [observability 2.0, wide events, unified observability, three pillars, high cardinality, AI agents]
description: Explains Observability 2.0 and wide events, how to design them, and how GreptimeDB stores wide events alongside metrics, logs, and traces.
---

# Observability 2.0

Observability 2.0 is an industry term for an approach to telemetry, not a product category. It usually refers to retaining wide events and analyzing them without deciding every question in advance.

GreptimeDB's [data model](./data-model.md) supports native metrics, logs, and traces alongside wide events. This page focuses on the wide-event approach associated with Observability 2.0. You can store metrics, logs, traces, and wide events in GreptimeDB. Start with the signals you have and add wide events where they help.

## The Limits of Three Pillars

Metrics, logs, and traces were first built as separate systems because each answers a different question and has a different access pattern: numeric trends over time, text search, and the path of a single request. Keeping them separate creates three problems when an investigation needs all of them:

1. **Separate context**: When signals are stored and queried in separate systems, correlating an alert with the relevant logs and traces takes extra work.
2. **Questions fixed at collection time**: Pre-aggregated metrics answer known questions efficiently, but cannot recover dimensions that were not recorded.
3. **Lost structure**: Plain-text logs often contain useful fields that are expensive to parse and index later.

Storing the signals in one system with shared schema concepts and query tools removes these boundaries, and wide events retain more context alongside them.

## Wide Events

A wide event is a structured record with many fields describing one operation or business event. It can include high-cardinality values such as user IDs, session IDs, trace IDs, and request attributes.

### What is a Wide Event?

For example, an event for a POST request might include user and subscription data, database and cache operations, HTTP attributes, outcome, and duration:

```json
{
  "timestamp": "2026-08-12T08:15:30Z",
  "method": "POST",
  "path": "/articles",
  "service": "articles",
  "outcome": "ok",
  "status_code": 201,
  "duration": 268,
  "user": {
    "id": "fdc4ddd4-8b30-4ee9-83aa-abd2e59e9603",
    "subscription": { "plan": "free", "trial": true }
  },
  "db": {
    "query": "INSERT INTO articles (...)"
  },
  "cache": { "operation": "write" },
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```

Filter or redact credentials, personal data, query parameters, prompts, and request bodies before ingestion.

<AnchorAlias id="metrics-logs-and-traces-as-projections" />
<AnchorAlias id="views-derived-from-context-rich-events" />

### Views Derived from Wide Events

In this approach, a wide event can produce several views:

- a metric aggregated by status and time window;
- a searchable log record containing the event details;
- a trace or span view linked by trace and span IDs.

Use native metrics for fixed aggregations, and standard trace data for call graphs and latency analysis.

## AI and the Need for Fine-Grained Observability

AI applications often need to relate model requests, responses, tool calls, latency, token use, evaluations, and application state. A structured event can keep this context queryable when the instrumentation captures it.

Session and conversation IDs can be stored as ordinary high-cardinality columns. Choose fields, retention periods, and redaction rules for prompts and responses from the questions you need to answer.

The [table semantic layer](./semantic-layer.md) can describe what each table represents so that agents and tools do not have to infer signal type, source, or metric type from column names.

<AnchorAlias id="why-greptimedb-is-built-for-this" />

## How GreptimeDB Supports Wide Events

<AnchorAlias id="unified-tag--timestamp--field-model" />
<AnchorAlias id="sql--promql-for-cross-signal-correlation" />
<AnchorAlias id="flow-engine-for-real-time-derivation" />
<AnchorAlias id="wide-events-in-production" />

GreptimeDB stores wide events in regular time-indexed tables. Pipeline, SQL, and Flow support different stages of the approach:

| Stage | GreptimeDB capability | Role |
| --- | --- | --- |
| Ingest, when needed | [Pipeline](/user-guide/logs/use-custom-pipelines.md) | Parse, transform, and enrich incoming logs before storage. |
| Store and analyze | Time-indexed tables and SQL | Retain wide events for detailed and retrospective analysis. |
| Derive | [Flow](/user-guide/flow-computation/overview.md) | Continuously aggregate incoming rows into separate metrics tables. |

Native metrics, logs, traces, and raw events can each use separate tables with their own schemas, retention policies, and indexes.

Pipeline and Flow handle different stages. Pipeline parses, transforms, and enriches logs during ingestion. Its output is structured, multi-column data; when those fields retain the context of an operation or business event, each row can serve as a wide event. Flow can continuously aggregate the same event rows as they arrive into metrics tables for dashboards and alerts.

![Pipeline can process logs during ingestion, while Flow can aggregate incoming event rows into a derived metrics table.](/optional-pipeline-flow.svg)

For example, Flow can derive a status metric from an event table:

```sql
CREATE FLOW http_status_count
SINK TO status_metrics
AS
SELECT
  status_code,
  COUNT(*) AS count,
  date_bin('1 minute'::INTERVAL, timestamp) AS time_window
FROM access_logs
GROUP BY status_code, time_window;
```

The stored events remain available for detailed SQL queries, while the sink table serves fixed dashboards and alerts efficiently.

<AnchorAlias id="trade-offs" />

## Design Wide Events

- **Choose fields from the questions you ask.** Include the identifiers and attributes used in investigations, such as user, session, and trace IDs.
- **Set retention separately.** Keep raw events for detailed queries and derived tables for long-term trends, each with its own TTL.
- **Propagate identifiers.** Record the same trace and request IDs in every service, with one name and type per field, so that events can be joined.
- **Use native metrics for fixed aggregations.** Counters, gauges, histograms, recording rules, dashboards, and alerts work directly on metrics tables.

<AnchorAlias id="getting-started" />

## Adoption Paths

### Keep Native Signals and Unify Storage and Query

Continue using existing ingestion protocols. Query metrics with PromQL, query all signal types with SQL, and use the Jaeger-compatible API for traces. Store each signal in separate GreptimeDB tables, and use shared identifiers and SQL when cross-signal analysis is needed. This path minimizes instrumentation and dashboard changes.

Start with [Prometheus](/user-guide/ingest-data/for-observability/prometheus.md), [logs](/user-guide/logs/overview.md), [OpenTelemetry](/user-guide/ingest-data/for-observability/opentelemetry.md), or [traces](/user-guide/traces/overview.md).

### Add Raw Events Where Full Context Matters

Instrument selected business operations or AI workflows as structured events. If the context starts in logs, use [Pipeline](/user-guide/logs/use-custom-pipelines.md) to extract and transform it into structured columns during ingestion. Keep the event table for retrospective analysis, and use [Flow](/user-guide/flow-computation/overview.md) to derive metrics for known dashboards and alerts.

The two paths can coexist: native signals for standard monitoring, and raw events for the operations you investigate in depth.

## Further Reading

- [The history of the three pillars of observability](https://greptime.com/blogs/2026-08-11-observability-three-pillars-history) — Why the signals were stored separately, and the approaches to unifying them
- [Observability 2.0 and the Database for It](https://greptime.com/blogs/2025-04-25-greptimedb-observability2-new-database) — An earlier description of the wide-event approach
- [Unified Storage for Observability - GreptimeDB's Approach](https://greptime.com/blogs/2024-12-24-observability) — GreptimeDB's unified storage model
- [Agent Observability: Can the Old Playbook Handle the New Game?](https://greptime.com/blogs/2025-12-11-agent-observability) — Context needed for AI application debugging
- [Scaling Observability at Poizon](https://greptime.com/blogs/2025-05-06-poizon-observability-greptimedb-monitoring-use-case) — Raw events and continuous aggregation in production
