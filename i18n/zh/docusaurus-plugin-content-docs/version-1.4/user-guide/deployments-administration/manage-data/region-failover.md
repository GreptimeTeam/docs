---
keywords: [Region Failover, 故障恢复, 恢复时间, 共享存储, Kafka WAL]
description: 介绍 Region Failover 功能及其在 GreptimeDB 中的应用，包括开启 Region Failover、WAL 相关的数据丢失风险、恢复时间和改进恢复时间的建议等内容。
---

# Region Failover

Region Failover 提供了从 Region 故障中恢复的能力。使用 Kafka WAL (Remote WAL) 或[企业版集群的对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md)（预览，`durable` 模式），并使用共享存储时，Region Failover 可以在不丢失数据的情况下恢复 Region，但使用 `skip_wal` 写入且尚未 flush 的行除外。这是通过 [Region 迁移](/user-guide/deployments-administration/manage-data/region-migration.md) 实现的。

## 开启 Region Failover 


该功能仅在 GreptimeDB 集群模式下可用，并且需要满足以下条件

- 使用 Kafka WAL (Remote WAL) 或[企业版集群的对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md)（预览），或者使用 Local WAL 并设置 `allow_region_failover_on_local_wal=true`（在 Local WAL 上启用 Region Failover，Failover 过程中可能会导致数据丢失）
- 使用[共享存储](/user-guide/deployments-administration/configuration.md#storage-options) (例如：AWS S3)

如果想要在本地 WAL 上启用 Region Failover，需要设置 `allow_region_failover_on_local_wal=true` 在 [metasrv](/user-guide/deployments-administration/configuration.md#metasrv-only-configuration) 配置文件中。不建议启用此选项，因为它可能会导致数据丢失。

### 通过配置文件

在 [metasrv](/user-guide/deployments-administration/configuration.md#metasrv-only-configuration) 配置文件中设置 `enable_region_failover=true`.
另外，你还需要将 `region_failure_detector_initialization_delay` 设置为较大的值，并在 `region_failure_detector_initialization_delay` 期间内，启动[集群维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md)，以避免在 Datanode 启动或升级期间触发不必要的 Region Failover。

### 通过 GreptimeDB Operator

要通过 GreptimeDB Operator 启用 Region Failover，可以参考 [常见 Helm Chart 配置项](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#enable-region-failover) 了解更多详细信息。

## Region Failover 的恢复用时

使用 Kafka WAL (Remote WAL) 时，Region Failover 的恢复时间取决于：

- 尚未 flush 的 WAL 数据量
- 每个 Topic 的 region 数量，以及这些 region 在 Datanode 上的分布
- Kafka 集群的读取吞吐性能


### 读放大

在最佳实践中，[Kafka 集群所支持的 topics/partitions 数量是有限的](https://docs.aws.amazon.com/msk/latest/developerguide/bestpractices.html)（超过这个数量可能会导致 Kafka 集群性能下降）。
因此，GreptimeDB 允许多个 regions 共享一个 topic 作为 WAL。

属于特定 Region 的数据由数据文件和 WAL 中的数据（通常为 WAL[LastCheckpoint...Latest]）组成。特定 Region 的 failover 只需要读取该 Region 的 WAL 数据以重建内存状态，这被称为 Region 重放（region replaying）。如果多个 Region 共享一个 Topic，重放时会过滤掉其他 Region 的数据。读取的数据量与该 Region 自身 WAL 数据量之比称为读取放大（read amplification）。

Datanode 在同一批次中恢复同一 Topic 的多个 Region 时，只读取一次该 Topic，并将读到的数据分发给这些 Region。因此，多个 Region 可以共享 Topic，减少 Kafka 分区数量，恢复时也不必为每个 Region 重复读取。

读取的数据量取决于两个因素：

- 读取从这些 Region 所需的最早位置开始，包含写入该 Topic 的所有 Region 的数据。
- 同一 Topic 的 Region 分散到多个 Datanode 上恢复时，每个 Datanode 各读取一次该 Topic。

例如，为 [metasrv](/user-guide/deployments-administration/configuration.md#metasrv-only-configuration) 配置 128 个 Topic，如果整个集群包含 1024 个 Region（物理 Region），那么每 8 个 Region 将共享一个 Topic。如果一个 Datanode 在同一批次中恢复某个 Topic 的全部 8 个 Region，只需读取一次该 Topic。如果只恢复图 1 中的 Region 3，则还会读到其他 7 个 Region 的数据。

![Read Amplification](/remote-wal-read-amplification.png)

<p style={{"textAlign": "center"}}><b>(图 1：只恢复 Region 3 时，也会读取同一 Topic 中其他 Region 的数据)</b></p>

估算 WAL 回放时间时，用 Datanode 需要读取的 WAL 数据量除以 Kafka 的读取吞吐量。

### 改进恢复时间的建议

- 提高 flush 频率，减少需要回放的 WAL 数据。当 Region 的 WAL 估算大小超过 `flush_trigger_size`（默认 `512MB`）时，Metasrv 会触发 flush。调小该值可以缩短回放时间。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md)。
- 增加 Topic 数量，减少共享同一 Topic 的 Region。`num_topics` 的取值不要超出 Kafka 集群支持的 Topic 数量。如果对恢复时间非常敏感，我们建议每个 Region 都有自己的 Topic（即，每个 Topic 包含的 Region 数量为 1）。
