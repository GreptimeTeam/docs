---
title: "GreptimeDB Concepts Overview"
keywords: [GreptimeDB, features, data model, architecture, storage locations, key concepts]
description: Provides an overview of GreptimeDB, including its data model, architecture, storage locations, and core concepts.
---

# Concepts

GreptimeDB is an open-source [observability database](./why-greptimedb.md#what-an-observability-database-is). It uses one engine to process metrics, logs, and traces, and supports scalable deployments backed by object storage. The signals share Tag, Timestamp, and Field column semantics, but can remain in separate tables with different schemas and retention policies.

**Start here:**
- [Why GreptimeDB](./why-greptimedb.md) — What GreptimeDB is, unified processing, storage cost, scaling, and how to evaluate it with your own data
- [Data Model](./data-model.md) — Shared Tag, Timestamp, and Field semantics for metrics, logs, traces, and event data
- [Architecture](./architecture.md) — Standalone and distributed deployments, compute-storage separation, and component responsibilities

**Deep dives:**
- [Semantic Layer](./semantic-layer.md) — Optional metadata describing what each table represents and which entities and relationships the telemetry describes
- [Write Semantics](./write-semantics.md) — What an acknowledged write guarantees, safe retries, partial failures, and durability in each WAL mode
- [Storage Location](./storage-location.md) — Local storage, object storage, and per-table storage providers
- [Key Concepts](./key-concepts.md) — Tables, Regions, time index, data types, views, and Flow
- [Common Questions](./features-that-you-concern.md) — FAQ on updates, deletion, TTL, compression, high cardinality, performance, and JSON
- [Observability 2.0 and wide events](./observability-2.md) — How wide events work alongside native signals, and how to design them

## Further Reading

- [Observability Database: Should the Database Understand Telemetry?](https://greptime.com/blogs/2026-08-26-what-is-an-observability-database) — What an observability database is and what the definition requires of the engine
- [Observability 2.0 and the Database for It](https://greptime.com/blogs/2025-04-25-greptimedb-observability2-new-database) — An earlier description of the wide-event approach
- [Unifying Logs and Metrics](https://greptime.com/blogs/2024-06-25-logs-and-metrics)
- [GreptimeDB Storage Engine Design](https://greptime.com/blogs/2022-12-21-storage-engine-design)
