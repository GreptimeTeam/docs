---
title: "GreptimeDB Read Replicas Overview"
keywords: [enterprise, cluster, read replica, leader region, follower region]
description: Overview of the read replica feature in GreptimeDB Enterprise.
---

# Overview

Read Replicas are a key feature in GreptimeDB's Enterprise Cluster Edition, designed to enhance the overall read-write performance and scalability of the database system.

:::warning Warning
Read Replicas (Follower Regions) require [object storage](/user-guide/deployments-administration/configuration.md#storage-options) (e.g., AWS S3).
Because Follower Regions may be scheduled onto different Datanodes, they must share access to Region data through object storage. Clusters using only local storage are not supported.

Before allowing queries to read from Follower Regions, ensure that [GC](/user-guide/deployments-administration/manage-data/gc.md) is enabled on Metasrv and all Datanodes. Reading from Follower Regions is only supported when GC is enabled.
:::

In the Read Replica mechanism, clients write data to the **Leader Region (write replica)**, which then synchronizes the data to **Follower Regions (read replicas)**. Follower Regions serve as read-only replicas of the Leader Region. By [configuring Datanode groups](/enterprise/deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md), Leader Regions and Follower Regions can be deployed on different Datanode nodes, read and write requests are effectively isolated, preventing resource contention and delivering a smoother experience:

<p align="center">
    <img src="/read-replica-overview.png" alt="read-replica-overview" width="600"/>
</p>


<AnchorAlias id="principles" />
<AnchorAlias id="data-synchronization" />
<AnchorAlias id="data-read" />

## Data Freshness

Read replicas use the same data files in object storage as the Leader Region, so adding a replica does not copy the table data. Queries on a read replica return the most recent writes, including data that has not been flushed yet. Reading this data places a small load on the Leader Region.

## Next steps

* [Manage Read Replicas](/enterprise/read-replicas/manage-read-replicas.md)
* [Query Read Replicas](/enterprise/read-replicas/query-read-replicas.md)
