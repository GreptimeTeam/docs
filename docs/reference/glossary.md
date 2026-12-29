---
keywords: [cloud-native, observability, open-source, time-series database, connected vehicles, IoT, log, metrics, events, rust]
description: Definitions of GreptimeDB concepts and terms for observability data, storage, querying, and operations.
---

# GreptimeDB Glossary

This glossary defines GreptimeDB terms for observability data, storage, querying, and operations.

---

## A

### Anomaly Detection
The process of identifying data points, events, or observations that deviate significantly from the norm. In time-series data, anomaly detection helps in spotting unusual patterns that may indicate critical incidents.

### Append Only Table
A table that keeps every written row. It skips deduplication and row-level deletes, which makes it the usual choice for logs, traces, and events. Data expires through TTL. See [Append-only tables](/user-guide/deployments-administration/performance-tuning/design-table.md#when-to-use-append-only-tables).

---

## C

### Cardinality
The number of distinct values in a column, or of distinct Tag combinations (time series) in a table. GreptimeDB is designed for unlimited cardinality: identifiers such as `trace_id` or a user ID can be stored and queried as ordinary columns. See [High cardinality](/user-guide/concepts/features-that-you-concern.md#how-does-greptimedb-address-the-high-cardinality-issue).

### Cloud-Native Design
An architectural approach that uses cloud infrastructure and services for deployment, scaling, and recovery. GreptimeDB can run as a standalone process at the edge or as a distributed cluster.

### Columnar Storage
A data layout that stores values by column rather than by row. Queries can read only the columns they need, and values with similar types and distributions can be compressed together.

### Compaction
The background process that merges small SST files into larger ones. It reduces the number of files that a query reads, and removes deleted and expired rows. See [Compaction](/user-guide/deployments-administration/manage-data/compaction.md).

---

<AnchorAlias id="d-1" />

## D

### Datanode
The cluster component that hosts Regions. A Datanode writes data to the WAL and memory, flushes it to SST files in local or object storage, runs compaction, and executes the part of a query that touches its Regions. Adding Datanodes adds storage and query capacity.

### Decoupled Compute and Storage Architecture
An architecture in which compute and persistent data storage are managed separately. In distributed GreptimeDB deployments backed by shared object storage, Datanodes can be added or removed without moving every persistent data file between them.

---

## E

### Edge Database
A database deployed at the edge of a network, close to the data source or user, to minimize latency and optimize data processing in real-time.

### Edge Deployment
The practice of running a system close to its data source to reduce network latency and bandwidth use. GreptimeDB standalone can run on edge devices that meet its resource requirements.

### Event Management
The practice of collecting, organizing, and analyzing events such as logs, alerts, and state changes.

### Exemplar
A sample attached to a metric that points to a concrete request, usually through a `trace_id`. Exemplars let you go from a point on a chart to the trace behind it. See [Query exemplars](/user-guide/query-data/promql.md#query-exemplars).

---

## F

### Field
A column role for measurements, log content, trace attributes, and other values. Field columns do not participate in the primary key.

### Flow
A continuous computation defined with `CREATE FLOW`. It reads new data from source tables and writes the results, such as per-minute aggregates, to a sink table. See [Flow Computation](/user-guide/flow-computation/overview.md).

### Flow Engine
GreptimeDB's engine for continuous computation. It queries persisted source tables in batches and materializes results in sink tables.

### Flownode
The cluster component that runs Flows. A standalone instance includes the same function. See [Flow Computation](/user-guide/flow-computation/overview.md).

### Frontend
The cluster component that clients connect to. A Frontend accepts all supported protocols, checks permissions, plans queries, sends reads and writes to the Datanodes that host the Regions, and merges the results. Frontends are stateless and scale out independently.

### Full-Text Index
An index that speeds up searches for words and phrases in text columns, such as log messages. See [Full-Text Index](/user-guide/manage-data/data-index.md#full-text-index).

---

## G

### Garbage Collection (GC)
The process that deletes data files after no query or Region refers to them. In a cluster, Metasrv schedules it and Datanodes delete the files. See [Garbage Collection](/user-guide/deployments-administration/manage-data/gc.md).

---

## H

### HyperLogLog (HLL)
An algorithm that estimates the number of distinct values with a small, fixed amount of memory. HLL states can be stored and merged, so daily unique users can be computed from hourly states. See [Approximate Count Distinct](/reference/sql/functions/approximate.md#approximate-count-distinct-hll).

---

## I

### Interoperability
The ability to exchange data through interfaces that other systems already use. GreptimeDB accepts writes over OpenTelemetry (OTLP), Prometheus Remote Write, InfluxDB Line Protocol, Loki, Elasticsearch Bulk, OpenTSDB, Splunk HEC, MySQL, and PostgreSQL, and answers queries in SQL, PromQL, and the Jaeger query API. See [Protocols](/user-guide/protocols/overview.md).

### Inverted Index
An index that maps each value to the rows that contain it. It suits columns with few distinct values, such as a status code or a log level. See [Inverted Index](/user-guide/manage-data/data-index.md#inverted-index).

### IoT Database
A database optimized for high-frequency data from Internet of Things (IoT) devices, including time-series measurements, device events, and logs. It provides scalable storage and querying as the number of devices and data volume grow.

### IoT Observability
The use of metrics, logs, and events to monitor the state and behavior of IoT devices and the services that operate them, helping teams maintain reliability and diagnose performance problems.

---

## J

### JSON2
[`JSON2`](/user-guide/logs/json2.md) is a Beta column type for logs and other semi-structured data. It stores JSON subpaths in a structured columnar form and supports dot-path access, `json_get`, and optional type hints. JSON2 works with `last_row` and `last_non_null` merge modes on non-append-only tables, but cannot be a primary key.

---

<AnchorAlias id="l-1" />

## L

### Log Aggregation
Perform calculations on a set of logs to generate a single summary statistic for analysis and troubleshooting. For example, SUM, COUNT, etc.

### Log Management
The process of collecting, storing, querying, and visualizing log data to support performance analysis and security investigations.

### Logical and Physical Tables
A logical table is the table users create and query. A physical table is the internal storage table that holds its data. Mito Engine normally maps a logical table to its own physical storage, while Metric Engine can map many logical metric tables to shared physical tables. Sharing a physical table does not merge their logical schemas or query interfaces.

### LSM-Tree (Log-Structured Merge Tree)
The data structure behind GreptimeDB's storage engine. Writes go to the WAL and an in-memory table (memtable), a flush turns the memtable into an immutable sorted file (SST), and compaction merges SST files in the background. Writes stay sequential, which suits continuous, high-throughput ingestion.

---

<AnchorAlias id="m-1" />

## M

### Maintenance Mode
A cluster setting that pauses automatic Region operations, such as Region Failover, during planned work like an upgrade. See [Cluster Maintenance Mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md).

### Memtable
The in-memory buffer that holds recent writes of a Region, sorted for reading. A flush writes its content to an SST file.

### Merge Mode
The rule that a deduplicating table applies to rows with the same primary key and timestamp. `last_row` keeps the latest row, and `last_non_null` keeps the latest non-null value of each field. See [Create a table with merge mode](/reference/sql/create.md#create-a-table-with-merge-mode).

### Metasrv
The cluster component that manages metadata: databases, table schemas, Region routes, and node membership. It assigns Regions to Datanodes, coordinates DDL, Region migration, and failover, and stores its state in PostgreSQL, MySQL, or etcd.

### Metric Engine
GreptimeDB's storage engine for metrics workloads with many logical tables. It maps logical tables to shared physical wide tables so that they can reuse columns and metadata, reducing storage overhead and improving columnar compression and query efficiency. Metric Engine uses Mito Engine for physical storage.

### Mito Engine
The default storage engine in GreptimeDB. It uses an LSM-tree design with WAL, memtables, immutable SST files, and compaction, and stores data on local disks or object storage with a local cache for remote files.

---

## N

### Narthex
An experimental engine for storing and computing time series. The name comes from Greek myth: Prometheus used a fennel stalk, *narthex* in Greek, to steal fire and bring it to humanity. To try it, see [Write to Narthex](/user-guide/ingest-data/for-observability/prometheus.md#write-to-narthex).

### Native Histogram
A Prometheus histogram stored as one sample with dynamic buckets, instead of one time series for each bucket. It gives higher resolution with fewer series. See [Native histograms](/user-guide/ingest-data/for-observability/prometheus.md#native-histograms).

---

## O

### Object Store WAL
A WAL stored in object storage such as Amazon S3, so that a deployment needs neither a persistent disk for the WAL nor Kafka. It is experimental in standalone mode, and a preview feature of GreptimeDB Enterprise in cluster mode. See [Object Store WAL](/user-guide/deployments-administration/wal/object-store-wal.md).

### Observability
A measure of how well a system's internal state can be inferred from its outputs. Metrics, logs, traces, and events provide evidence for monitoring and debugging.

### Observability Database
A database that stores metrics, logs, traces, and events in one system and queries them together. See [Why GreptimeDB](/user-guide/concepts/why-greptimedb.md).

### OpenTelemetry
An open-source framework with APIs, SDKs, and protocols for collecting and exporting metrics, logs, and traces. GreptimeDB accepts these signals through OTLP/HTTP.

---

<AnchorAlias id="p-1" />

## P

### Pipeline
A GreptimeDB configuration that parses and transforms incoming data before storage. Processors parse or modify fields, the transform section maps fields to table columns and types, and a dispatcher can select a pipeline based on values in an incoming record. Pipelines support timestamp parsing, regular-expression matching, field extraction, and type conversion so that observability data can be stored in a structure that supports efficient queries.

### Primary Key
One or more Tag columns that identify a time series and set the sort order of the data. In a deduplicating table, a row written with the same primary key and timestamp as an existing row updates that row according to the merge mode. An append-only table keeps both rows, and its primary key is optional.

### PromQL (Prometheus Query Language)
The query language used by Prometheus for time-series data. GreptimeDB provides PromQL query interfaces for clients such as Grafana’s Prometheus data source. See [PromQL compatibility](/user-guide/query-data/promql.md#limitations) for test results, supported features, and known differences.

---

## R

### Read Replica
An Enterprise feature that adds read-only Follower Regions to a table to scale read workloads and reduce query load on Leader Regions. Leader and Follower Regions share data files in object storage. Datanode groups can place leaders and followers on different nodes to isolate read and write workloads, improve query response time, support geographically distributed access, and improve read availability. See [Read Replicas](/enterprise/read-replicas/overview.md).

### Region
A horizontal partition of a table, and the unit of storage, scheduling, and migration. Each Region is hosted by a Datanode. A cluster scales out by distributing Regions over more Datanodes.

### Region Failover
The automatic recovery of Regions after a Datanode fails. Metasrv reopens the Regions on other Datanodes, which read data files from shared storage and replay unflushed writes from Remote WAL. See [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md).

### Region Migration
Moving a Region from one Datanode to another, for example to balance load or to take a node out of service. With shared storage, the data files stay in place. See [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md).

### Remote WAL
A WAL kept outside the Datanodes, in Kafka. Unflushed writes survive the loss of a Datanode and its disk, which makes Region Failover possible without data loss. See [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md).

### Repartition
The process of adjusting table partition boundaries after creation by merging existing partitions and splitting them with new rules. Repartition is used to better match current data distribution, relieve hotspots, and reduce small cold regions.

### Rust
A systems programming language with static memory-safety guarantees. GreptimeDB is implemented in Rust.

---

## S

### Scalability
The ability to handle more data or queries by adding resources. A GreptimeDB cluster scales Frontends, Datanodes, and object storage independently, and [partitions](/user-guide/deployments-administration/manage-data/table-sharding.md) spread a table over the Datanodes.

### Semantic Graph
The entities found in telemetry, such as services, hosts, and Pods, and the relationships between them. It is part of the experimental Semantic Layer and is queried with SQL. See [Entities and relationships](/user-guide/concepts/semantic-layer.md#entities-and-relationships).

### Semantic Layer
Optional, experimental metadata that describes what each table represents, and a semantic graph of the entities and relationships found in the telemetry. Agents and other tools query it with SQL. See [Semantic Layer](/user-guide/concepts/semantic-layer.md).

### Skipping Index
An index that lets a query skip the blocks of data that cannot contain a value. It suits exact matches on columns with many distinct values, such as `trace_id`. See [Skipping Index](/user-guide/manage-data/data-index.md#skipping-index).

### Soft Drop
An experimental Enterprise feature for clusters that keeps a dropped table recoverable for a retention period. See [Soft-Drop Tables](/enterprise/soft-drop.md).

### SQL (Structured Query Language)
A standardized language for defining, managing, and querying relational data. GreptimeDB supports SQL for metrics, logs, traces, and event data.

### SST
An immutable, sorted data file that GreptimeDB writes when it flushes a memtable. SST files use the Apache Parquet format by default and can carry indexes.

### Stream Processing
The continuous processing of data as it arrives. GreptimeDB's Flow Engine processes new data in scheduled batches and keeps aggregation results up to date in a sink table.

---

<AnchorAlias id="t-1" />

## T

### Table Engine
The component that controls how table data is written, organized, compacted, and read. Mito Engine is the default for all signals. Metric Engine is built on Mito Engine for large numbers of metric tables. See [Table Engines](/reference/about-greptimedb-engines.md).

### Table Sharding
The technique of splitting a large table into multiple smaller partitions. In GreptimeDB, table sharding helps distribute load across regions and improve throughput for hot or large tables.

### Tag
A column role used to identify a time series. Rows with the same Tag values belong to the same series. Tags commonly store dimensions such as host names, service names, or device IDs and are declared as `PRIMARY KEY` columns.

### Time Index
The timestamp column that every GreptimeDB table has exactly one of. Data is organized by it, so queries with a time range read only the matching files, and functions such as time-window aggregation and downsampling use it.

### Time Series Database
A specialized database designed to handle time-series data, which consists of sequences of data points indexed by timestamps. GreptimeDB supports time-series workloads as part of a broader model for metrics, logs, traces, and event data.

### TQL (Telemetry Query Language)
A SQL extension that runs PromQL inside a SQL statement, for example `TQL EVAL`. The result can be combined with other SQL through a CTE. See [TQL](/reference/sql/tql.md).

### Trigger
An Enterprise feature that evaluates SQL rules at configured intervals and sends webhook notifications when their conditions match. Trigger supports Alertmanager-compatible labels and annotations.

### TTL (Time to Live)
How long data is kept. It can be set on a database or a table, and expired data is deleted automatically. See [TTL policies](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies).

---

## U

### UDDSketch
An algorithm that estimates quantiles, such as p99 latency, from a compact sketch with a configurable initial error rate. Its states can be stored and merged across time windows. See [Approximate Quantile](/reference/sql/functions/approximate.md#approximate-quantile-uddsketch).

### Unified Analysis
Analysis across signal types through shared query tools. GreptimeDB supports SQL across metrics, logs, traces, and event tables, and PromQL for metrics.

### Unified Observability
A database architecture that handles metrics, logs, traces, and events through shared data-model concepts, storage infrastructure, and query tools. GreptimeDB applies common Tag, Timestamp, and Field semantics across these signals while allowing them to remain in separate tables. Wide events are an optional modeling approach within this foundation.

---

## V

### Vector Processing
A query-execution technique that processes batches of values rather than one value at a time. GreptimeDB's query engine uses vectorized execution and can use SIMD instructions for supported operations.

### Vehicle Data Collection
The process of collecting vehicle data such as sensor readings, GPS locations, and diagnostics.

### Vehicle-Cloud Integrated TSDB
A deployment in which vehicle or edge systems collect data and a cloud service stores and queries the data from all vehicles.

---

## W

### WAL (Write-Ahead Log)
The log that records a write before it is acknowledged, so that data not yet flushed to SST files can be recovered after a failure. GreptimeDB can keep the WAL on a local disk, in Kafka (Remote WAL), or in object storage. See the [WAL Overview](/user-guide/deployments-administration/wal/overview.md).

### Wide Events
A structured telemetry record with many fields describing one operation or business event. A wide event can include high-cardinality values such as user IDs, session IDs, trace IDs, business attributes, and request metadata. It is commonly associated with the Observability 2.0 approach, and can be stored in GreptimeDB alongside metrics, logs, and traces.
