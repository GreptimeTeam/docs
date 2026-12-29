---
keywords: [disaster recovery, GreptimeDB, cross-region deployment, single cluster, high availability, metadata distribution, data distribution]
description: Four layouts of a GreptimeDB cluster across data centers and regions, the failures each one survives, and the capacity and latency each one needs.
---

# DR Solution Based on Cross-Region Deployment in a Single Cluster

A GreptimeDB cluster can span several data centers (DCs) and regions, and keep serving when one of them is lost. This page describes four layouts. Choose one by the failure that you need to survive and by the latency between your sites.

On this page, a *region* is a geographic region, such as a city. A *Region* with a capital R is the unit in which GreptimeDB stores and moves the data of a table.

<AnchorAlias id="solution-comparison" />

## Choose a layout

| Layout | Survives the loss of | Capacity to reserve | Write latency includes |
| --- | --- | --- | --- |
| [Data in one region, metadata across two](#metadata-across-2-regions-data-in-the-same-region) | Any one DC | DC 1 and DC 2 can each carry the full load | A round trip between two regions |
| [Data across two regions, three DCs](#data-across-2-regions) | Any one DC | Any two DCs can carry the full load | A round trip between two regions |
| [Data across two regions, metadata across three](#metadata-across-3-regions-data-across-2-regions) | Any one DC or any one region | Regions A and B can each carry the full load | A round trip between two regions |
| [Data across three regions](#data-across-3-regions) | Any one DC or any one region | Any two regions can carry the full load | A round trip between two regions |

As a reference for planning, a round trip often takes about 2 ms between DCs in one region, 7 ms between nearby regions, and 30 ms between distant regions. Measure the values between your own sites.

<AnchorAlias id="how-disaster-recovery-works-in-greptimedb" />

## Requirements for every layout

Losing a DC must leave three kinds of state available, and the Datanodes in the other DCs must be able to reach them:

- **WAL**: use [Remote WAL](/user-guide/deployments-administration/wal/remote-wal/configuration.md). Place three replicas of each topic in three sites, and set `min.insync.replicas = 2`. A site is a DC, or a region for the layouts that survive the loss of a region. Every acknowledged write is then in at least two sites, and writes continue when one site is lost. With replicas in only two sites, losing one of them can stop writes or lose the latest ones. The Kafka controllers also need a majority after the loss. A write is acknowledged after all in-sync replicas have it, so the round trip to the farthest one is part of the write latency.
- **Data files**: use object storage that remains available after the loss, with its data written synchronously to more than one DC, or to more than one region for the layouts that survive the loss of a region. Asynchronous bucket replication can lose recently flushed files.
- **Metadata**: the metadata backend must keep serving. etcd needs a majority of its members, so the layouts distribute five members as 2-2-1 over DCs or regions. For MySQL or PostgreSQL, set up replication and automatic failover across the same sites. Run Metasrv nodes in at least two sites.

Then enable [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md), which is off by default. When Datanodes are lost, it reopens their Regions on the remaining Datanodes. The entry point for clients, such as a load balancer or DNS, must also route around the lost site.

## Layouts

### Metadata across 2 regions, data in the same region

![DC 1 and DC 2 in region A serve traffic with two metadata members each, and DC 3 in region B holds one metadata member](/dr-2dc-serving-1-region.svg)

DC 1 and DC 2 serve reads and writes. DC 3 holds the fifth metadata member and the third Kafka replica, so that a majority remains when DC 1 or DC 2 is lost. It runs no Datanodes. This layout fits a region that has only two DCs. If the region has three, use the [single-region solution](./overview.md#dr-solution-based-on-single-region-deployment-in-a-single-cluster), which avoids the round trip to another region.

To recover from the loss of region A, keep [backups](./export-import-v2.md) in another region, or choose a layout that survives it.

### Data across 2 regions

![Three data centers in two regions serve traffic, with metadata members distributed 2-2-1](/dr-3dc-serving-2-regions.svg)

All three DCs serve reads and writes, and data is replicated to region B. The cluster continues when any one DC is lost.

This layout covers the loss of one DC, not of region A, which holds four of the five metadata members and two of the three Kafka replicas. To keep serving after the loss of a region, use the next layout. If region A is lost in this layout, recover the service in region B in this order:

1. Restore a majority of the Kafka controllers and at least two in-sync replicas of each topic, with the WAL that the Regions still need. Writes that Kafka had replicated only within region A are lost, unless they were already flushed to data files that region B has.
2. Check that the data files are available in region B.
3. [Recover the cluster from a metadata snapshot](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md). The procedure reuses the existing WAL and data files. Choose the most recent metadata that is available:
   - **The etcd member in region B**: run `etcdctl snapshot save` against it, which works without a majority. The file includes the metadata changes that reached this member after the last scheduled snapshot. In step 3 of the procedure, [restore the file to a new etcd cluster](/user-guide/deployments-administration/manage-metadata/manage-etcd.md#restore) instead of importing a metadata snapshot.
   - **The latest scheduled metadata snapshot**: use it if the etcd member is unavailable, or if the member had lost contact with region A before the failure and the scheduled snapshot contains newer tables. Store scheduled snapshots outside region A. Tables created after the snapshot are not in the recovered cluster.

If the WAL cannot be recovered, restore from a [data backup](./export-import-v2.md) instead.

### Metadata across 3 regions, data across 2 regions

![Four data centers in regions A and B serve traffic, and DC 5 in region C holds one metadata member](/dr-5dc-serving-2-regions.svg)

Regions A and B serve reads and writes. Region C holds a metadata member and a Kafka replica, so that a majority remains when any one region is lost. The cluster continues after the loss of a DC or a region.

Region C runs no Datanodes, so it needs fewer resources than regions A and B.

### Data across 3 regions

![Five data centers in three regions serve traffic, with one metadata member each](/dr-5dc-serving-3-regions.svg)

All three regions serve reads and writes, and the cluster continues after the loss of a DC or a region. The remaining two regions take over the load, so each region reserves less spare capacity than with two serving regions.

Requests can travel between any two regions. This layout suits workloads that accept the latency between the most distant pair.

## Verify the deployment

Before you go live, stop one DC, and then one region if the layout covers it. Check that:

- Metadata, Kafka, and object storage stay available.
- The Regions of the lost Datanodes are open on other Datanodes. See [Verify the upgrade](/user-guide/deployments-administration/upgrade-procedure.md#verify-the-upgrade) for the query that lists Regions without a leader.
- Writes acknowledged before the stop are returned by queries.
- The recovery time and the latency under full load meet your targets.
