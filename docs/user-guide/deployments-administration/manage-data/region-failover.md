---
keywords: [region failover, GreptimeDB, data recovery, Kafka WAL, read amplification, distributed mode, region migration, recovery time, shared storage, configuration]
description: Covers enabling and understanding region failover in GreptimeDB, including prerequisites, WAL-related data loss risks, and the impact of read amplification on recovery time with Kafka WAL.
---

# Region Failover

Region Failover provides the ability to recover regions from region failures. With Kafka WAL (Remote WAL) or the [object store WAL for Enterprise clusters](/enterprise/deployments-administration/object-store-wal.md) (preview, in `durable` mode), and shared storage, Region Failover can recover regions without losing data, except rows written with `skip_wal` that were not flushed. This is implemented via [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md).

## Enable the Region Failover

This feature is only available on GreptimeDB running on distributed mode and

- Using Kafka WAL (Remote WAL), the [object store WAL for Enterprise clusters](/enterprise/deployments-administration/object-store-wal.md) (preview), or Local WAL with `allow_region_failover_on_local_wal=true` (enabling region failover on Local WAL may lead to data loss during failover)
- Using [shared storage](/user-guide/deployments-administration/configuration/storage.md) (e.g., AWS S3)

If you want to enable region failover on local WAL, you need to set `allow_region_failover_on_local_wal=true` in [metasrv](/user-guide/deployments-administration/configuration/metasrv.md) configuration file. It's not recommended to enable this option, because it may lead to data loss.

### Via configuration file
Set `enable_region_failover=true` in the [metasrv](/user-guide/deployments-administration/configuration/metasrv.md) configuration file. Additionally, set `region_failure_detector_initialization_delay` to a larger value and enable [Cluster Maintenance Mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md) within the `region_failure_detector_initialization_delay` period to avoid triggering unnecessary Region Failover during datanode startup or upgrades.

### Via GreptimeDB Operator

To enable region failover via GreptimeDB Operator, you can refer to [Common Helm Chart Configurations](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#enable-region-failover) for more details.

## The recovery time of Region Failover

The recovery time of Region Failover with Kafka WAL (Remote WAL) depends on:

- the amount of WAL data that has not been flushed.
- the number of regions per Topic, and how these regions are spread over Datanodes.
- the Kafka cluster read throughput performance.

### The read amplification

In best practices, [the number of topics/partitions supported by a Kafka cluster is limited](https://docs.aws.amazon.com/msk/latest/developerguide/bestpractices.html) (exceeding this number can degrade Kafka cluster performance). 
Therefore, GreptimeDB allows multiple regions to share a single topic as the WAL.

The data belonging to a specific region consists of data files plus data in the WAL (typically `WAL[LastCheckpoint...Latest]`). The failover of a specific region only requires reading the region's WAL data to reconstruct the memory state, which is called region replaying. If multiple regions share a single topic, the replay filters out the entries of other regions. The ratio of the data read to the region's own WAL data is known as read amplification.

When a Datanode recovers several regions of the same topic in one batch, it reads the topic once and distributes the entries to these regions. Regions can therefore share topics, which keeps the number of Kafka partitions low, without repeating the read for each region.

The amount of data read depends on two factors:

- The read starts from the earliest position that any of these regions needs, and covers the entries of all regions that write to the topic.
- When the regions of a topic are recovered on several Datanodes, each of these Datanodes reads the topic.

For example, configure 128 topics for [metasrv](/user-guide/deployments-administration/configuration/metasrv.md), and if the whole cluster holds 1024 regions (physical regions), every 8 regions will share one topic. A Datanode that recovers all 8 regions of a topic in one batch reads the topic once. A Datanode that recovers only Region 3, as shown in Figure 1, also reads the entries of the other 7 regions.

![To recover Region 3, the Datanode reads the shared topic from the earliest position that Region 3 needs to the latest entry. Of the 21 entries read, 3 belong to Region 3.](/remote-wal-region-replay.svg)

<p style={{"textAlign": "center"}}><b>(Figure 1: recovering only Region 3 also reads the entries of the other regions in the topic)</b></p>

To estimate the WAL replay time, divide the amount of WAL data that the Datanodes read by the Kafka read throughput.

### Suggestions for improving recovery time

- Flush more often, so that less WAL data has to be replayed. Metasrv triggers a flush when the estimated WAL size of a region exceeds `flush_trigger_size`, which defaults to `512MB`. A smaller value shortens the replay. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md).
- Use more topics, so that fewer regions share a topic. Set `num_topics` within the number of topics that your Kafka cluster supports. If you are very sensitive to recovery time, we recommend that each region have its own topic (i.e., Number of regions per Topic is 1).
