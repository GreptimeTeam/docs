---
title: "GreptimeDB WAL Overview"
keywords: [WAL, Write-Ahead Logging, Local WAL, Remote WAL, GreptimeDB]
description: This section describes the WAL (Write-Ahead Logging) in GreptimeDB, including the advantages and disadvantages of Local WAL and Remote WAL.
---
# Write-Ahead Logging (WAL)

The [Write-Ahead Logging](/contributor-guide/datanode/wal.md#introduction)(WAL) in GreptimeDB persistently records every data modification to ensure no memory-cached data loss. GreptimeDB provides four WAL storage options:

- **Local WAL**: Uses an embedded storage engine([raft-engine](https://github.com/tikv/raft-engine)) within the [Datanode](/user-guide/concepts/architecture.md).

- **Remote WAL**: Uses [Apache Kafka](https://kafka.apache.org/) as the external(remote) WAL storage component.

- **Object Store WAL**: An experimental provider that stores the WAL as objects in an object store such as S3. It supports standalone mode in open-source GreptimeDB, and [cluster mode in GreptimeDB Enterprise](/enterprise/deployments-administration/object-store-wal.md) as a preview.

- **Noop WAL**: A no-op WAL provider for emergency situations when Kafka or the local WAL becomes unavailable. Does not store any data.

## Local WAL

### Advantages

- **Low latency**: The local WAL is stored within the same process as the Datanode, eliminating network overhead and providing low write latency.

- **No extra components**: The WAL is co-located with the Datanode, so nothing else has to be deployed or operated.

- **Durable on cloud disks**: Put the WAL on a persistent volume such as AWS EBS or GCP Persistent Disk, and data survives process crashes, Pod restarts, and rescheduling to another node. To also cover sudden node failure with zero [Recovery Point Objective](https://en.wikipedia.org/wiki/Disaster_recovery#Recovery_Point_Objective) (RPO), set `sync_write = true`, which fsyncs each write before acknowledging it. By default, the WAL is fsynced every 5 seconds.

### Disadvantages

- **High RTO**: Because the WAL resides on the same node as the Datanode, the [Recovery Time Objective](https://en.wikipedia.org/wiki/Disaster_recovery#Recovery_Time_Objective) (RTO) is relatively high. After a Datanode restarts, it must replay the WAL to restore the latest data, during which time the node remains unavailable.

- **Single-Point Access Limitation**: Only the Datanode that wrote the local WAL can read it. [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) works while the source Datanode is running, because the Region is flushed before the handover. After a Datanode failure, other Datanodes cannot replay its unflushed writes, so use Remote WAL for [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) without data loss.

## Remote WAL

### Advantages

- **Low RTO**: By decoupling WAL from the Datanode, [Recovery Time Objective](https://en.wikipedia.org/wiki/Disaster_recovery#Recovery_Time_Objective) (RTO) is minimized. If a Datanode crashes, the Metasrv can trigger a [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) to move affected regions to healthy nodes, which replay the unflushed data from Kafka.

- **Multi-Consumer Subscriptions**: Remote WAL supports multiple consumers subscribing to WAL logs simultaneously, enabling features such as region hot standby and [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md), thereby enhancing system availability and flexibility.

### Disadvantages

- **External dependencies**: Remote WAL relies on an external Kafka cluster, which increases the complexity of deployment, operation, and maintenance.

- **Network overhead**: Since WAL data needs to be transmitted over the network, careful planning of cluster network bandwidth is required to ensure low latency and high throughput, especially under write-heavy workloads.

## Object Store WAL

Object Store WAL is an experimental WAL provider that stores the WAL in an object store such as S3. Open-source GreptimeDB supports it in standalone mode only. GreptimeDB Enterprise also supports it in cluster mode as a preview.

### Advantages

- **No extra components**: The WAL can use the same object store as the data files, so nothing else has to be deployed or operated.

- **Object store durability**: By default, a write is acknowledged only after it is durable in the object store, so it is as durable as the object store itself.

- **No persistent volume for the WAL**: The Datanode does not need a local persistent volume for the WAL. Standalone still keeps its metadata under the data home.

### Disadvantages

- **Higher write latency**: By default, a write is acknowledged only after it is stored in the object store, which takes tens of milliseconds on a cloud object store.

- **Request cost**: Every write to the object store is a request. At the default settings, periodic writes alone make up to 10 requests per second per node, and heavy load adds more.

- **Experimental**: Its configuration and behavior may change. Cluster mode is available only in GreptimeDB Enterprise, as a preview.

For detailed configuration, see the [Object Store WAL](/user-guide/deployments-administration/wal/object-store-wal.md) page. For GreptimeDB Enterprise clusters, see [Object Store WAL for Clusters](/enterprise/deployments-administration/object-store-wal.md).

## Noop WAL

Noop WAL is a special WAL provider for emergency situations when the configured WAL provider becomes temporarily unavailable. It does not store any WAL data and is only available in cluster mode. Do not use it in a cluster that uses the object store WAL, or acknowledged writes can be lost.

For detailed configuration, see the [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md) page.

## Next steps

- [Local WAL](/user-guide/deployments-administration/wal/local-wal.md) — configuring the embedded WAL.

- [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md) — configuring Kafka as the WAL backend.

- [Object Store WAL](/user-guide/deployments-administration/wal/object-store-wal.md) — storing the WAL in an object store in standalone mode (experimental). For GreptimeDB Enterprise clusters, see [Object Store WAL for Clusters](/enterprise/deployments-administration/object-store-wal.md) (preview).

- [Noop WAL](/user-guide/deployments-administration/wal/noop-wal.md) — the emergency no-op provider.