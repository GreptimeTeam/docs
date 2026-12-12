---
keywords: [continuous aggregation, flow management, standalone mode, Flownode components, Flownode limitations]
description: How Flownode schedules and runs continuous queries in standalone and distributed deployments.
---

# Flownode

## Introduction


`Flownode` provides Flow computation capabilities to the database.
`Flownode` manages `flows` which are tasks that receive data from the `source` and send data to the `sink`.

`Flownode` support both `standalone` and `distributed` mode. In `standalone` mode, `Flownode` runs in the same process as the database. In `distributed` mode, `Flownode` runs in a separate process and communicates with the database through the network.

From v1.4.0-beta.1, Flownode runs all flows in [batching mode](./batching_mode.md). It periodically queries persisted source tables and writes the results to sink tables.

## Components

- **Flow Manager**: A central component responsible for managing the lifecycle of all flows.
- **Task Executor** runs the query for each flow in a `BatchingTask`.
- **Flow Task**: Represents a single, independent data flow, containing the logic for transforming data from a source to a sink.
