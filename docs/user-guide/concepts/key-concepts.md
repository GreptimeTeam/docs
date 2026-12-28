---
keywords: [key concepts, database, table, time index, primary key, append-only, TTL, table engine, Region, partition, WAL, compaction, Narthex, inverted index, full-text index, skipping index, Pipeline, Flow, semantic layer]
description: Defines the main GreptimeDB concepts, covering data organization, storage, indexes, and processing.
---

# Key Concepts

## Data Organization

### Database

A database is a namespace for tables and other objects. It groups data for management and access.

### Time-Series Table

A GreptimeDB table follows a relational schema and has exactly one time index. Columns use Tag, Timestamp, and Field semantics. Metrics, logs, traces, and events use the same table model, with schemas and options suited to each signal.

Tables can be created with SQL or automatically from supported ingestion protocols. See [Data Model](./data-model.md).

### Time Index and Primary Key

The time index records sample or event time and lets the storage engine organize and prune data by time.

Primary-key columns use Tag semantics. They identify a time series or a group of records, and set the sort order of the data.

### Deduplicating and Append-Only Tables

In a deduplicating table, writing a row with the same primary key and time index as an existing row updates that row according to the table's [`merge_mode`](/reference/sql/create.md#create-a-table-with-merge-mode). This suits metrics.

An [append-only table](/reference/sql/create.md#create-an-append-only-table) keeps every row, and its primary key is optional. This suits logs and traces.

### Data Types

GreptimeDB columns are strongly typed. Automatic schema generation can create tables and add compatible columns, but values written to an existing column must match or be cast to its data type. See [Data Types](/reference/sql/data-types.md).

### TTL

TTL (time to live) sets how long data is kept. It can be set on a database or a table, and expired data is deleted automatically. See [TTL policies](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies).

### Semantic Layer

The semantic layer describes what each table represents, such as its signal type, source, and unit, and how the entities in the data relate. Agents and tools query it with SQL. See [Semantic Layer](./semantic-layer.md).

## Storage

### Table Engine

A table engine controls how table data is written, organized, compacted, and read. The main engines are:

- **Mito Engine**: The general-purpose engine for time-indexed tables, including logs, traces, and event data.
- **Metric Engine**: Built on Mito Engine and optimized for large numbers of Prometheus-style metric tables. Each metric is a logical table, and many logical tables share one physical table.

See [Table Engines](/reference/about-greptimedb-engines.md).

<AnchorAlias id="table-region" />

### Region

A Region is a physical partition of a table and the basic unit of storage, scheduling, and migration. In a cluster, Regions are placed on different Datanodes. Clients access tables through Frontend without addressing Regions directly.

### Partition

Partition rules split a table into Regions by ranges or hashes of column values, which spreads writes and queries across Datanodes. See [Table Sharding](/user-guide/deployments-administration/manage-data/table-sharding.md).

### Write-Ahead Log (WAL)

By default, GreptimeDB records each write in the WAL before it acknowledges the write, and uses the WAL to recover data that is not yet in data files. The WAL can be stored on local disk or in Kafka, among other options. See [WAL](/user-guide/deployments-administration/wal/overview.md).

### Storage Location

Data files can be stored on local disk or in object storage such as Amazon S3, Google Cloud Storage, and Azure Blob Storage. With object storage, memory and local disk cache recent and frequently used data. See [Storage Location](./storage-location.md).

### Storage Format

Data files (SSTs) use the columnar Parquet format by default.

**Narthex** (experimental) is a storage format for metrics that organizes data by time series. It works with the native PromQL engine. To try it, see [Write to Narthex](/user-guide/ingest-data/for-observability/prometheus.md#write-to-narthex).

### Compaction

Compaction merges small data files into larger ones in the background, which reduces the files a query reads and removes deleted and expired rows. See [Compaction](/user-guide/deployments-administration/manage-data/compaction.md).

## Index

An index lets a query skip data that cannot match its filter. Indexes are optional and can be added to an existing table. See [Data Indexes](/user-guide/manage-data/data-index.md).

### Inverted Index

An [inverted index](/user-guide/manage-data/data-index.md#inverted-index) suits columns with few distinct values, such as a status code or a log level.

### Skipping Index

A [skipping index](/user-guide/manage-data/data-index.md#skipping-index) suits exact matches on columns with many distinct values, such as `trace_id`. It takes less storage than an inverted index.

### Full-Text Index

A [full-text index](/user-guide/manage-data/data-index.md#full-text-index) speeds up searches for words and phrases in text columns, such as log messages.

## Processing and Computation

### Pipeline

Pipeline processes data during ingestion. It can parse, transform, enrich, and route incoming records before storing them in tables. See [Pipeline](/user-guide/logs/use-custom-pipelines.md).

### Flow

A Flow is a continuous computation over incoming rows after they reach source tables. It updates and materializes its result in a sink table, which can be queried and managed like other tables. See [Flow Computation](/user-guide/flow-computation/overview.md).

### View

A view is a named SQL query presented as a virtual table. It stores the query definition, not a materialized copy of its result; querying the view reads the underlying tables. See [View](/user-guide/query-data/view.md).
