---
keywords: [disaster recovery, GreptimeDB, DR solutions, backup and restore, single-region deployment, region failover, active-active failover, cross-region deployment, RTO, RPO]
description: Choose a disaster recovery (DR) solution for GreptimeDB by the failure to survive, RPO, and RTO, from backups of a single node to a cluster that spans regions.
---

# Disaster Recovery

GreptimeDB provides disaster recovery (DR) solutions that range from backups of a single node to a cluster that spans three regions. This page helps you choose one, and describes what each solution needs.

<AnchorAlias id="solution-comparison" />

## Choose a solution

Choose by the failure that you need to survive, then by RPO, RTO, and cost. RPO and RTO are the design targets of each topology.

| Solution | Survives the loss of | RPO | RTO | Cost | Suits |
| --- | --- | --- | --- | --- | --- |
| [Standalone with backups](#dr-solution-for-greptimedb-standalone) | A node | Backup interval | Minutes to hours | Low | Small deployments on one node |
| [Standalone with Remote WAL and object storage](#dr-solution-for-greptimedb-standalone) | A node and its disk | 0 | Minutes | Low to medium | One node whose data must outlive the host |
| [Cluster in one region](#dr-solution-based-on-single-region-deployment-in-a-single-cluster) | A node or an availability zone | 0 | Seconds to minutes | Medium | Most production clusters |
| [Active-active failover](#dr-solution-based-on-active-active-failover) (Enterprise) | A node or a site | Changes that are not replicated yet | Set by the traffic switch | Low | Small to medium-sized or edge deployments without a distributed cluster |
| [Cluster across regions](#dr-solution--based-on-cross-region-deployment-in-a-single-cluster) | A data center or a region | 0 | Seconds to minutes | High | Medium to large deployments with the highest availability requirements |
| [Backup and restore](#dr-solution-based-on-br) | A cluster, or a region if the backups are in another one | Backup interval | Minutes to hours | Low | Workloads that accept the loss of one backup interval |

Combine any of them with backups. Replication also copies a mistaken `DELETE` or `DROP TABLE`, and a backup keeps an earlier state.

## Basic Concepts

- **Recovery Point Objective (RPO)**: how much recent data the business can lose, expressed as time.
- **Recovery Time Objective (RTO)**: how long the service can be unavailable.

![Timeline: RPO covers the data lost before a disaster, and RTO covers the downtime after it](/dr-rto-rpo.svg)

<AnchorAlias id="component-architecture" />
<AnchorAlias id="greptimedb" />

## What needs protection

Frontend, Datanode, and Metasrv nodes can be replaced. The state that a recovery depends on is in three places:

![Compute nodes are replaceable; object storage, the WAL, and the metadata backend hold the state to protect](/dr-state.svg)

| State | Contents | How to protect it |
| --- | --- | --- |
| Data files | Flushed data and indexes | Object storage keeps them independently of the nodes. Services such as Amazon S3 can also [replicate a bucket](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication.html) to another region |
| Write-ahead log (WAL) | Acknowledged writes that are not flushed yet | With [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md), Kafka keeps them in several replicas. With local WAL, they are on the disk of one node |
| Metadata | Databases, table schemas, and the location of each [Region](/user-guide/concepts/key-concepts.md) | Cluster: etcd, MySQL, or PostgreSQL with high availability, plus [snapshots](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md). Standalone: a backup of the metadata directory |

An RPO of 0 requires all three to survive the failure with every acknowledged write. To reach it when a region is lost, use object storage that writes to more than one region synchronously. S3 cross-region replication is asynchronous, so recently flushed files may not have reached the other region, and Kafka may no longer keep their WAL. Rows written with `skip_wal` are protected only after they are flushed.

<AnchorAlias id="solutions-introduction" />

## Solutions

### DR solution for GreptimeDB Standalone

**With local storage.** If the WAL and the data files are on the local disk, recover the node from a backup. Take [Export/Import V2](./export-import-v2.md) snapshots, or disk snapshots from your platform, such as [Amazon EBS snapshots](https://docs.aws.amazon.com/prescriptive-guidance/latest/backup-recovery/backup-recovery-ec2-ebs.html).

**With Remote WAL and object storage.** Written data is outside the host, so it survives the loss of the node and its disk:

![A new standalone host restores the metadata backup, reads data files from object storage, and replays the WAL from Kafka](/dr-standalone-recovery.svg)

A standalone instance keeps its metadata on the local disk, in `<data_home>/metadata`. See [Storage Location](/user-guide/concepts/storage-location.md). [Back up the metadata](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) after you create, alter, or drop tables, because the new host only knows the tables in the backup.

### DR solution based on single-region deployment in a single cluster

This is the common production setup. The cluster runs in one region, spread over availability zones (AZs). An AZ is a data center, or an isolated part of one.

![A cluster over three AZs: after Datanode 1 is lost, Region Failover reopens its Regions on the Datanodes in the other AZs](/dr-single-region.svg)

When a Datanode fails, Region Failover reopens its Regions on other Datanodes, which read the data files from object storage and replay the unflushed writes from Kafka. Frontends are stateless, and the remaining Metasrv nodes elect a new leader.

To reach the RPO and RTO in the table:

1. Use [shared storage](/user-guide/deployments-administration/configuration/storage.md) and [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md), and enable [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md), which is off by default.
2. Spread Kafka brokers over the AZs, with three replicas for each WAL topic and `min.insync.replicas = 2`. A write is then acknowledged only after two brokers have it.
3. Run the metadata backend with high availability across the AZs. See [Metadata Management](/user-guide/deployments-administration/manage-metadata/overview.md).
4. Run at least two Frontends and two Metasrv nodes, and size the Datanodes so that the remaining AZs can carry the full load.
5. Keep the WAL replay short. See [The recovery time of Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md#the-recovery-time-of-region-failover).
6. Run a failover drill before you go live, and measure the actual recovery time.

[Production Deployment](/user-guide/deployments-administration/production-deployment.md) contains a complete Helm example and describes the behavior for each kind of failure.

### DR solution based on Active-Active Failover

Two standalone nodes back each other up. This solution suits small to medium-sized or edge deployments, and needs no distributed cluster.

![Two standalone nodes at two sites serve reads and writes and replicate to each other asynchronously, and an external component switches the traffic](/dr-active-active.svg)

Both nodes serve reads and writes. If a node or the network between the sites fails, the healthy node continues, keeps the pending changes on its local storage, and sends them after the peer recovers. Put the nodes in different regions to survive the loss of a region.

If a node and its local storage are lost together, the changes that it had not replicated are lost with them, so monitor the replication delay. The recovery time depends on the load balancer, client driver, or service discovery that switches the traffic.

Active-active failover is available in GreptimeDB Enterprise. See [DR solution based on Active-Active Failover](/enterprise/deployments-administration/disaster-recovery/dr-solution-based-on-active-active-failover.md).

### DR solution  based on cross-region deployment in a single cluster

One cluster spans several data centers and regions. When a data center or a region is lost, Region Failover reopens its Regions in the remaining ones.

![Five data centers in three regions serve reads and writes, and Remote WAL and object storage are replicated across them](/dr-5dc-serving-3-regions.svg)

Kafka, the object storage, and the metadata backend must also survive the loss of a region. A write is acknowledged after Kafka has replicated it, so the latency between the regions adds to the write latency.

For four layouts, the failures that they survive, and the capacity that they need, see [Cross-region deployment in a single cluster](./dr-solution-based-on-cross-region-deployment-in-single-cluster.md).

<AnchorAlias id="backup-and-restore" />

### DR solution based on BR

Back up a cluster regularly to storage in another region. If the cluster cannot be recovered, restore the backup to a new cluster.

![Cluster 1 writes regular snapshots to backup storage in region B, and cluster 2 in region B is restored from them](/dr-backup-restore.svg)

Use [Export/Import V2](./export-import-v2.md) for new backups. It creates snapshots that you can verify, covers all data or a time range, and resumes interrupted jobs. The recovery time is the time needed to import the data, so measure it with a restore drill.

## References

- [Export and Import Data with Export/Import V2](./export-import-v2.md)
- [Data Export & Import](./back-up-&-restore-data.md) for backups created with the earlier tools
- [Metadata Export & Import](./back-up-&-restore-meta-data.md)
- [Recover a Cluster from a Metadata Snapshot](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md)
