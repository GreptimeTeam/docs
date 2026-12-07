---
keywords: [重分区, repartition, GC, 对象存储, GreptimeDB, Helm Chart]
description: 介绍 GreptimeDB 的重分区流程，以及在执行前需要准备的 GC 和对象存储配置，并提供 Helm Chart 的常见配置示例。
---

# 重分区

重分区可以在表创建后调整分区规则。GreptimeDB 通过 `ALTER TABLE` 的分区设置、拆分与合并能力来完成重分区，详细语法请参考 [ALTER TABLE](/reference/sql/alter.md#split-or-merge-partitions)。

重分区仅支持分布式集群。

:::warning 警告
不要在生产环境中对使用[对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md#预览阶段的限制)的表执行重分区，否则已确认的写入可能丢失，或被旧值覆盖。
:::

## 原理

重分区的核心是在线调整分区规则和 Region 路由，而不是把数据手工迁移到新的表。
GreptimeDB 会通过更新每个 Region 的 manifest 文件引用切换到新的分区布局，从而让分区规则重新贴合当前的数据分布。

当业务流量模式发生变化时，这种方式可以帮助你继续保持分区规则与负载匹配，而不需要重建整张表。

重分区期间，写入可能会出现短暂波动，建议客户端开启重试机制。

## 什么时候需要重分区

如果出现下面这些情况，就可以考虑重分区：

- 某些 Region 的写入或查询明显更热，负载长期不均衡；
- 业务分布发生变化，原有分区边界已经不再合适；
- 部分 Region 变得很小且很冷，希望通过合并减少资源占用；
- 需要把某个分区进一步细分，以改善写入并发或查询性能。

通常来说，当分区规则已经不能很好地反映当前数据分布时，就值得考虑重分区。

## 如何发现热点分区

在做重分区之前，建议先确认哪些 Region 已经出现热点。
你可以先把 Region 级别的统计信息和分区规则关联起来，找出最热的规则：

```sql
SELECT
  t.table_name,
  r.region_id,
  r.region_number,
  p.partition_name,
  p.partition_description,
  r.region_role,
  r.written_bytes_since_open,
  r.region_rows
FROM information_schema.region_statistics r
JOIN information_schema.tables t
  ON r.table_id = t.table_id
JOIN information_schema.partitions p
  ON p.table_schema = t.table_schema
  AND p.table_name = t.table_name
  AND p.greptime_partition_id = r.region_id
WHERE t.table_schema = 'public'
  AND t.table_name = 'your_table'
ORDER BY r.written_bytes_since_open DESC
LIMIT 10;
```

如果某些 Region 的 `written_bytes_since_open` 长期明显更高，通常就说明这条分区规则比较热，适合优先考虑拆分。

同时也建议检查 Region 对应的节点是否正常，避免把节点抖动误判为热点：

```sql
SELECT
  p.region_id,
  p.peer_addr,
  p.status,
  p.down_seconds
FROM information_schema.region_peers p
WHERE p.table_schema = 'public'
  AND p.table_name = 'your_table'
ORDER BY p.region_id, p.peer_addr;
```

如果节点状态正常，而热点信号持续存在，就可以继续设计重分区方案。

## 前置条件

:::warning 警告
该功能仅在 GreptimeDB 的分布式集群中可用，并且

- 使用[共享对象存储](/user-guide/deployments-administration/configuration.md#storage-options)（例如 AWS S3）
- 在 metasrv 和所有 datanode 上启用 [GC](/user-guide/deployments-administration/manage-data/gc.md)

否则你无法执行重分区。
:::

当前开源版支持使用 `PARTITION ON COLUMNS` 将未分区表调整为分区表，也支持通过多次 `SPLIT PARTITION` / `MERGE PARTITION` 组合继续调整已有分区。最常见的后续调整场景是 1 拆 2 或 2 合 1；对于更复杂的分区变更，也可以通过逐步拆分和合并来完成。

对象存储用于保存 region 文件，GC 则负责在引用释放后再回收旧文件，避免重分区过程中误删仍在使用的数据。

如需了解详细配置，请参考：

- [GC](/user-guide/deployments-administration/manage-data/gc.md)
- [对象存储配置](/user-guide/deployments-administration/configuration.md#storage-options)

合并分区时，如果某个输入 SST 的分区表达式与其所在 Region 不一致，SST 归属检查会失败。如果 Region 定义了分区表达式，未记录表达式的 SST 也无法通过检查。拆分分区和一对一重新分区会跳过这项检查。

归属检查在发布 staging 路由前执行。如果后续 remap 在 staging 阶段失败，请等待重新分区回滚完成。执行 compaction 前，按受影响的 Region ID 查询 [`information_schema.region_info`](/reference/sql/information-schema/region-info.md)，确认每个 Leader 都已恢复到 `Leader(Writable)`。在 `EnteringStaging` 状态下，Region 尚不可写，会拒绝手动 compaction 请求。在 `Staging` 状态下，请求会返回成功，但不会重写文件。

子分区可能只继承了一个旧 SST，常规 compaction 可能跳过这样的文件。请将下面的 `table_name` 替换为目标表名，执行严格窗口 compaction，重写继承的 SST。

```sql
ADMIN COMPACT_TABLE('table_name', 'strict_window', 'window=3600');
```

该命令向表中的每个 Region 发送 Region compaction 请求，包括本次合并以外的 Region。
`window=3600` 指定一小时的窗口宽度，处理范围覆盖表中的所有时间窗口。待 compaction 完成后再重试合并。

在已启用实验性表级 compaction 的企业版中，Region compaction 无法重写共享层的 SST。Region 0 的 Leader 所在的 Datanode 会在同一时间窗口内凑齐 `min_sources` 个符合条件的 SST 后调度表级 compaction，默认需要 `8` 个。如果没有新文件满足条件，剩余文件会一直等待。要处理单个符合条件的 SST，请在该 Datanode 的 `[enterprise_datanode.experimental_table_compaction]` 下设置 `min_sources = 1`，重启该节点使配置生效。这个阈值对该节点调度的所有表生效。该文件须由 Region 0 导入，且所有参与的 Region 均已接收。待压缩结果发布后，再重试合并。

### 通过 GreptimeDB Operator

如果你使用 GreptimeDB Operator 部署，可以参考 [常见 Helm Chart 配置项](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md) 快速完成 GC 和对象存储配置。

## 重分区示例

你可以先为未分区表创建分区，后续再通过合并和拆分来持续调整分区规则。

先为未分区表创建分区：

```sql
ALTER TABLE sensor_readings PARTITION ON COLUMNS (device_id, area) (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South',
  device_id >= 100 AND area <= 'East',
  device_id >= 100 AND area > 'East'
);
```

再调整已有分区。下面的示例展示了如何将 `device_id < 100` 的设备的分区键 `area` 从 `South` 更改为 `North`：

```sql
ALTER TABLE sensor_readings MERGE PARTITION (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South'
);

ALTER TABLE sensor_readings SPLIT PARTITION (
  device_id < 100
) INTO (
  device_id < 100 AND area < 'North',
  device_id < 100 AND area >= 'North'
);
```

若需要引入新的分区列，可以使用 `SPLIT PARTITION ... ON COLUMNS`。以下示例从仅按 `device_id` 分区的表出发，将 `area` 引入为新的分区列：

```sql
ALTER TABLE sensor_readings PARTITION ON COLUMNS (device_id) (
  device_id < 100,
  device_id >= 100
);

ALTER TABLE sensor_readings SPLIT PARTITION (
  device_id < 100
) ON COLUMNS (device_id, area) INTO (
  device_id < 100 AND area < 'South',
  device_id < 100 AND area >= 'South'
);
```

拆分完成后，表的分区列将更新为 `(device_id, area)`。

## 延伸阅读

如果你希望查看包含更多背景说明和完整示例的教程，请参考博客文章：[如何在 GreptimeDB 中在线拆分与合并分区](https://greptime.cn/blogs/2026-03-19-greptimedb-repartition-guide)。

:::caution 注意
重分区仅支持在分布式集群中执行。请确认 GC 与对象存储已正确配置后，再运行相关操作。
:::
