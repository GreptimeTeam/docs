---
keywords: [disaster recovery, GreptimeDB, DR solutions, backup and restore, single-region deployment, region failover, active-active failover, cross-region deployment, RTO, RPO]
description: Overview of disaster recovery (DR) solutions in GreptimeDB, including basic concepts, component architecture, and various DR solutions such as standalone, single-region deployment in a single cluster, active-active failover, cross-region deployment, and backup & restore.
---

# Disaster Recovery

GreptimeDB is a distributed database designed to withstand disasters. It provides disaster recovery (DR) solutions that range from backups of a single node to a cluster that spans three regions.

This document contains:
* Basic concepts in DR.
* The deployment architecture of GreptimeDB and Backup & Restore (BR).
* The DR solutions that GreptimeDB provides, and what each one protects against.
* A comparison of these DR solutions.

## Basic Concepts

* **Recovery Time Objective (RTO)**: refers to the maximum acceptable amount of time that a business process can be down after a disaster occurs before it negatively impacts the organization.
* **Recovery Point Objective (RPO)**: refers to the maximum acceptable amount of time since the last data recovery point. This determines what is considered an acceptable loss of data between the last recovery point and the interruption of service.

The following figure illustrates these two concepts:

![RTO-RPO-explain](/RTO-RPO-explain.svg)

* **Write-Ahead Logging (WAL)**: persistently records every data modification to ensure data integrity and consistency.

GreptimeDB storage engine is a typical [LSM Tree](https://en.wikipedia.org/wiki/Log-structured_merge-tree) :
![LSM-tree-explain](/LSM-tree-explain.svg)

The data written is going firstly persisted into WAL, then applied into Memtable in memory. Under specific conditions (e.g., exceeding the memory threshold), the Memtable will be flushed and persisted as an SSTable. So the DR of WAL and SSTable is key to the DR of GreptimeDB.

* **Region**: a contiguous segment of a table, and also could be regarded as a partition in some relational databases. Read [Table Sharding](/contributor-guide/frontend/table-sharding.md#region) for more details.

## Component architecture

### GreptimeDB

Before digging into the specific DR solution, let's explain the architecture of GreptimeDB components in the perspective of DR:
![Component-architecture](/Component-architecture.svg)

GreptimeDB is designed with a cloud-native architecture based on storage-compute separation:
* **Frontend**:  the ingestion and query service layer, which forwards requests to Datanode and processes, and merges responses from Datanode.
* **Datanode**:  the storage layer of GreptimeDB, and is an LSM storage engine. Region is the basic unit for storing and scheduling data in Datanode. A region is a table partition, a collection of data rows. The data in region is saved into Object Storage (such as AWS S3). Unflushed Memtable data is written into WAL and can be recovered in DR.
* **WAL**: persists the unflushed Memtable data in memory. It will be truncated when the Memtable is flushed into SSTable files. It can be local disk-based (local WAL) or Kafka cluster-based (remote WAL).
* **Object Storage**: persists the SSTable data and index.

The GreptimeDB stores data in object storage such as [AWS S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DataDurability.html) or its compatible services, which is designed to provide 99.999999999% durability and 99.99% availability of objects over a given year. And services such as S3 provide [replications in Single-Region or Cross-Region](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication.html), which is naturally capable of DR.

At the same time, the WAL component is pluggable, e.g. using Kafka as the WAL service that offers a mature [DR solution](https://www.confluent.io/blog/disaster-recovery-multi-datacenter-apache-kafka-deployments/).

### Backup and restore

![BR-explain](/BR-explain.svg)

The Backup & Restore (BR) tool backs up databases in full or for a specified time range. For new backups, use [Export/Import V2](./export-import-v2.md), which creates verifiable snapshots and resumes interrupted jobs.
When a cluster encounters a disaster, you can restore the cluster from backup data. Use BR together with the other solutions as an additional copy of your data.

## Solutions introduction

### DR solution for GreptimeDB Standalone

This solution protects a single node. It fits small deployments that run without a cluster.

If the Standalone keeps its WAL and data on the local disk, recover it from backups:
* RPO: the backup interval.
* RTO: minutes or hours, determined by the size of the data to restore.

On an IaaS platform, use the platform's disk snapshots. For example, Amazon EC2 with EBS volumes provides a [Backup and Recovery solution](https://docs.aws.amazon.com/prescriptive-guidance/latest/backup-recovery/backup-recovery-ec2-ebs.html).

For a lower RPO and RTO, run the Standalone with remote WAL and object storage:
![DR-Standalone](/DR-Standalone.svg)

The WAL is written to the Kafka cluster and the data is stored in object storage, so the ingested data survives the loss of the node and its local disk. This topology is designed for **RPO=0** and an **RTO in minutes**.

To recover on a new host, you need three things: the Kafka cluster with the WAL of unflushed writes, the object storage, and the metadata. A standalone instance keeps its metadata (catalogs, schemas and table definitions) under `<data_home>/metadata` on the local disk (see [Storage Location](/user-guide/concepts/storage-location.md)). Back it up with [Metadata Export & Import](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md).

### DR solution based on single-region deployment in a single cluster

![Single-region-single-cluster](/Single-region-single-cluster.svg)

This solution protects against the loss of a node or an AZ inside one region, and is designed for zero RPO and a second- or minute-level RTO. It is the common production baseline, and the cross-region solutions below are built on top of it. An AZ here is a logical unit of disaster recovery: a data center, or a compartment of a data center.

The cluster lives in one region, with its roles spread over the AZs that region offers:

* **Frontend** is stateless. Run several replicas behind a load balancer so that a failed replica only affects the requests in flight on it. See [Role Replicas Configuration](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#role-replicas-configuration).
* **Metasrv** runs as several replicas that elect a leader; losing a follower is transparent, and losing the leader costs a re-election. The metadata lives in an external backend: etcd, MySQL or PostgreSQL. Run that backend with high availability and back it up. See [Metadata Management](/user-guide/deployments-administration/manage-metadata/overview.md) and [Metadata Export & Import](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md).
* **Datanode** holds the regions. When one fails, [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md) reopens its regions on the surviving Datanodes. Enable it on a cluster that uses [shared storage](/user-guide/deployments-administration/configuration.md#storage-options) and remote WAL. With local WAL, the unflushed data of the failed node stays on that node's disk, so use remote WAL to recover without data loss.
* **Kafka** (remote WAL) and the **object storage** hold the state that outlives the node. Give Kafka a replication factor that tolerates the loss of a broker, and spread brokers and Datanodes over the AZs.

Latencies:
- Reads, writes and replication use same-region round trips only

Supports High Availability:
- A single node is unavailable with almost the same performance, once its regions are reopened elsewhere
- A single AZ is unavailable and the cluster keeps serving, with the same performance if the surviving AZs are sized for the full load

To reach this RPO and RTO:

1. Enable [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md), which is off by default.
2. Reserve capacity on the surviving Datanodes for the regions of a failed node.
3. Keep WAL replay short. See [The recovery time of Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md#the-recovery-time-of-region-failover).
4. Run a failover drill before going live.

To protect against the loss of the whole region, use one of the cross-region solutions below, or store regular backups in another region.

### DR solution based on Active-Active Failover

![Active-active failover](/active-active-failover.svg)

This solution protects against the loss of a node or a site. It fits small and medium-sized or edge deployments that run without remote WAL or object storage.

Two standalone nodes both serve reads and writes, and replicate data changes to each other asynchronously. If a peer or the inter-site network fails, the healthy node continues serving, retains pending changes on its local storage, and sends them after the peer recovers. Deploy the nodes in different regions for region-level DR.

The RPO is the amount of changes that have not been replicated when a node and its local storage are lost together. Keep the replication delay low and monitor it. The RTO is determined by the external load balancer, client driver, or service discovery that switches the traffic.

:::tip NOTE

**Active-Active Failover  is only available in GreptimeDB Enterprise.**

:::

For more information about this solution, see [DR solution based on Active-Active Failover](/enterprise/deployments-administration/disaster-recovery/dr-solution-based-on-active-active-failover.md).

### DR solution  based on cross-region deployment in a single cluster

![Cross-region-single-cluster](/Cross-region-single-cluster.svg)

This solution protects against the loss of a whole region. It fits medium-to-large scale deployments that require zero RPO, and is designed for region-level fault tolerance, scalable writes, zero RPO and a second- or minute-level RTO.

The cluster spans three regions. Remote WAL and object storage, both with cross-region DR enabled, replicate the data. If Region 1 becomes unavailable, its table regions are opened and recovered in the other regions. Region 3 serves as a replica for the majority protocol of Metasrv.

To reach this RPO and RTO:

1. Enable [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md), which is off by default.
2. Deploy Kafka, the object storage, the metadata backend and the traffic entry point across regions. If the metadata backend is MySQL or PostgreSQL, set up its cross-region replication.
3. Reserve capacity in the surviving regions for the full load. The Datanode selector assigns regions by round-robin, lease or load.

For the possible layouts of data centers and regions, see [DR solution based on cross-region deployment in a single cluster](./dr-solution-based-on-cross-region-deployment-in-single-cluster.md).

### DR solution based on BR

![/BR-DR](/BR-DR.svg)

This solution protects against the loss of a whole cluster or region at a low cost. It fits workloads that accept an RPO of one backup interval.

GreptimeDB Cluster 1 is deployed in region 1. The BR process regularly backs up the data from Cluster 1 to region 2. If a disaster in region 1 makes Cluster 1 unrecoverable, restore the backup to a new cluster (Cluster 2) in region 2 to resume services.

The RPO is the backup interval. The RTO is the time needed to restore the data, in minutes or hours depending on the data size.

Read [Export and Import Data with Export/Import V2](./export-import-v2.md) for details.

### Solution Comparison

Choose a solution by the failure you need to survive, then by RPO, RTO and cost. The RPO and RTO columns are the design targets of each topology.


|     DR solution | Error Tolerance Objective |  RPO | RTO | TCO | Scenarios | Remote WAL & Object Storage | Notes |
| ------------- | ------------------------- | ----- | ----- | ----- | ---------------- | --------- | --------|
|  DR solution for Standalone| Single-Region | Backup Interval | Minute or Hour level | Low | Small deployments that run on a single node |  Optional | |
|  DR solution based on single-region deployment in a single cluster | Single-Region, node and AZ level | 0 | Second or minute level | Medium | The common production baseline for a cluster that lives in one region | Required | Enable Region Failover |
|  DR solution based on Active-Active Failover | Cross-Region | Depends on pending changes and the failure mode | Depends on external failover | Low | High requirements for availability and reliability in small and medium-sized or edge deployments |  Optional | Commercial feature |
|  DR solution based on cross-region deployment in a single cluster| Multi-Regions | 0 | Second or minute level | High | High requirements for availability and reliability in medium-to-large scenarios |  Required | |
|  DR solution based on BR | Cross-Region when backups are stored in another region | Backup Interval | Minute or Hour level | Low | Workloads that accept an RPO of one backup interval | Optional | |


## References

* [Export and Import Data with Export/Import V2](./export-import-v2.md)
* [Backup & restore data](./back-up-&-restore-data.md)
* [DR solution based on Active-Active Failover ](/enterprise/deployments-administration/disaster-recovery/dr-solution-based-on-active-active-failover.md)
* [DR solution based on cross-region deployment in a single cluster](./dr-solution-based-on-cross-region-deployment-in-single-cluster.md)
* [S3 Replicating objects overview](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication.html)
