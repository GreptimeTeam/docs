---
keywords: [备份元数据, 备份数据库, GreptimeDB 备份]
description: GreptimeDB 备份指南，包括备份元数据和数据库的步骤。
---

# 备份

## 备份元数据

GreptimeDB 集群的元数据存储可以存储在 etcd 或者关系数据库中。对于重要的集群，建议使用云厂商提供的关系数据库服务（rds）并开启定期备份功能。

请参考[元数据导出与导入工具](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) 了解更多细节。

## 备份数据库

对象存储一般会存储多个副本，因此存储在对象存储上的 GreptimeDB 数据能够应对磁盘和节点故障。如需在误删表、误删数据或错误写入后恢复数据，请定期备份数据库。

可使用以下方式创建备份：

- [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md)：创建可校验的快照，导出或导入中断后可以继续执行。
- [数据导出和导入工具](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-data.md)：使用 `COPY DATABASE` 导出数据。

在 GreptimeDB 企业版集群中，还可以开启[软删除](/enterprise/soft-drop.md)，在保留期内恢复误删的表。

你也可以开启对象存储的多版本特性，用于找回被误删或误覆盖的对象。如果集群使用[对象存储 WAL](/enterprise/deployments-administration/object-store-wal.md#对象存储)，不要为它使用的 bucket 开启多版本特性。

