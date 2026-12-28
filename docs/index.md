---
title: "GreptimeDB"
keywords: [observability database, open source observability database, observability data, observability tools, cloud native database, data observability, observability platform, edge database, IoT edge computing, edge cloud computing, log management, log aggregation, high cardinality, sql query examples, opentelemetry collector, GreptimeDB]
description: Documentation for GreptimeDB, an open-source observability database for metrics, logs, traces, and wide events, with entry points for getting started, the user guide, AI agents, and the SQL reference.
---

import AgentOnboarding from '@site/src/components/AgentOnboarding';

# GreptimeDB Documentation

**GreptimeDB** is an open-source [observability database](/user-guide/concepts/why-greptimedb.md#what-an-observability-database-is) that stores metrics, logs, and traces in one engine. Run it as the single OpenTelemetry backend in place of Prometheus, Loki, and Elasticsearch, keep the data on object storage, and query all of it with [SQL](/user-guide/query-data/sql.md) and [PromQL](/user-guide/query-data/promql.md).

**Try it in the browser.** The [live demo](https://live.greptime.cloud/) is a GreptimeDB instance that receives metrics, logs, and traces from the [OpenTelemetry Demo](https://opentelemetry.io/docs/demo/) continuously. Query it from the built-in dashboard, with no installation or sign-up.

<HomeCards>

- **[Getting Started](/getting-started/overview.md)**

  Install GreptimeDB, write your first rows, and run your first query.

- **[User Guide](/user-guide/overview.md)**

  Ingestion protocols, queries, pipelines, flows, and running GreptimeDB in production.

- **[For AI Agents](/faq-and-others/vibecoding.md)**

  Run GreptimeDB from a coding agent, with no custom integration.

- **[Reference](/reference/sql/overview.md)**

  SQL syntax, functions, and data types.

</HomeCards>

## Ask about GreptimeDB

Installation, ingestion, queries, configuration — answered from this documentation.

<AskAI />

## Why GreptimeDB

**Replace three systems with one.** Metrics, logs, and traces go into one engine with native OpenTelemetry support, instead of a separate store, query language, and operational overhead for each signal.

[OpenAI](/user-guide/concepts/why-greptimedb.md#what-production-users-report) stores the metrics, events, and logs of Apache Spark in GreptimeDB. Metrics recorded for every Spark task add millions to tens of millions of time series a day.

**Pay object-storage prices.** S3, Azure Blob, and GCS are the primary store, and compute scales independently of them. Compared with raw data on block storage such as EBS, storage cost drops by up to 50x. See [how the storage cost adds up](/user-guide/concepts/why-greptimedb.md#how-the-storage-cost-adds-up).

[OceanBase Cloud](/user-guide/concepts/why-greptimedb.md#what-production-users-report) keeps 300 TB of logs and audit data on GreptimeDB and cut log storage cost by 60%+ after moving from Loki.

**Keep your collectors and dashboards.** [Prometheus remote write](/user-guide/ingest-data/for-observability/prometheus.md) and [OTLP](/user-guide/ingest-data/for-observability/opentelemetry.md) on the write path, [PromQL](/user-guide/query-data/promql.md) and the [Jaeger API](/user-guide/query-data/jaeger.md) on the read path, each on its own HTTP endpoint. SQL arrives over the [MySQL](/user-guide/protocols/mysql.md) and [PostgreSQL](/user-guide/protocols/postgresql.md) wire protocols. [Grafana](/user-guide/integrations/grafana.md) dashboards keep working. Each [protocol page](/user-guide/protocols/overview.md) lists the endpoints and features it supports.

**Give agents one query interface.** In [Agent RCA Bench](https://rca-bench.greptime.com/), six models investigated the same 14 incidents on GreptimeDB and on Prometheus, Loki, and Tempo: 40% fewer wrong diagnoses, 48% fewer input tokens read, about 45% lower cost to run.

More in [Why GreptimeDB](/user-guide/concepts/why-greptimedb.md) and [What an Observability Database Is](/user-guide/concepts/why-greptimedb.md#what-an-observability-database-is).

## Build with AI agents

The quickstart guide is hosted as a fetchable Markdown file. A coding agent reads it at runtime, with no installation required.

<AgentOnboarding />

- **[MCP Server](/user-guide/integrations/mcp.md)** — query tools an agent can call: SQL, TQL, and range queries, read-only by default. It also manages pipelines and dashboards, which write.
- **[Skills](/faq-and-others/vibecoding.md)** — pipelines, flows, triggers, table design, and performance diagnosis, in the [Agent Skills](https://agentskills.io/) format.
- **[Semantic layer](/user-guide/semantic-layer/overview.md)** — what each table means and how the entities behind it relate, queried with ordinary SQL.
- **[llms.txt](https://docs.greptime.com/llms.txt)** — a structured index of the whole site; append `.md` to any page URL for its raw Markdown.

## Keep exploring

- [Tutorials](/tutorials/k8s-metrics-monitor.md): end-to-end walkthroughs, such as monitoring a Kubernetes cluster.
- [GreptimeDB Enterprise](/enterprise/overview.md): read replicas, workload isolation, RBAC, audit logging, and active-active failover for small and medium-sized or edge deployments.
- [Contributor Guide](/contributor-guide/overview.md): internals, for anyone working on GreptimeDB itself.
- [Roadmap](https://greptime.com/blogs/2026-02-11-greptimedb-roadmap-2026): the project's direction and planned work.
- [Release Notes](/release-notes): every released version.
- [FAQ](/faq-and-others/faq.md): common questions about deployment, ingestion, and queries.
