---
 keywords: [GreptimeDB, 元数据备份, 恢复, 迁移, etcd, MySQL, PostgreSQL, 灾难恢复]
 description: 介绍如何在不同的存储后端（etcd、MySQL、PostgreSQL）之间备份、恢复和迁移 GreptimeDB 元数据，以及确保数据一致性的最佳实践。
---

# 备份、恢复和迁移

GreptimeDB 通过其 CLI 工具提供元数据备份和恢复功能。该功能支持所有主要的元数据存储后端，包括 etcd、MySQL 和 PostgreSQL。有关使用这些功能的详细说明，请参阅[备份和恢复](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)指南。

## 备份

为了获得最佳的备份可靠性，建议在 DDL（数据定义语言）操作（即建表、删表、修改表结构等）较少的时段进行元数据备份。这有助于确保数据一致性，并降低部分或不完整备份的风险。

执行备份的步骤：

1. 确认 GreptimeDB 集群处于正常运行状态
2. 使用 CLI 工具执行备份，按照[备份和恢复](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)指南中的导出元数据步骤操作
3. 确保备份输出文件已创建，且文件大小大于 0

## 恢复

如果集群使用对象存储 WAL，请先阅读[恢复元数据快照](/enterprise/deployments-administration/object-store-wal.md#恢复元数据快照)。Region 可能无法打开，尚未 flush 的写入可能丢失。

按照[从元数据快照恢复集群](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md)操作，其中包含每一步的命令、验证方法和回滚方式。操作顺序如下：

1. 停止写入和 DDL，确定原集群的[待分配表 ID](/user-guide/deployments-administration/maintenance/sequence-management.md)。
2. 停止所有组件。
3. 将[快照恢复](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#导入操作)到一个全新的、空的元数据存储。
4. 只启动 Metasrv，使用新的存储。开启维护模式和恢复模式，暂停 Procedure Manager，并设置待分配表 ID。
5. 启动 Datanode 和 Frontend，恢复 Procedure Manager，再[修复表元数据](/user-guide/deployments-administration/maintenance/table-reconciliation.md)。
6. 验证各表，然后关闭恢复模式和维护模式。

## 迁移

我们建议在 DDL（数据定义语言）操作（即建表、删表、修改表结构等）较少的时段进行元数据迁移，以确保数据一致性并降低部分或不完整迁移的风险。

如果集群使用对象存储 WAL，请先阅读[恢复元数据快照](/enterprise/deployments-administration/object-store-wal.md#恢复元数据快照)。Region 可能无法打开，尚未 flush 的写入可能丢失。

将元数据从一个存储后端迁移到另一个存储后端的步骤：

1. [暂停 Procedure Manager](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md)，等待执行中的 procedure 结束，使快照包含所有元数据变更。可以用[设置待分配的表 ID](/user-guide/deployments-administration/maintenance/sequence-management.md#设置待分配的表-id)中的 `INFORMATION_SCHEMA.PROCEDURE_INFO` 查询进行确认。
2. 从源存储备份元数据。
3. 停止集群的所有组件。
4. 将元数据恢复到目标存储，目标存储必须为空。
5. 将 Metasrv 指向目标存储：修改 [Metasrv 配置](/user-guide/deployments-administration/manage-metadata/configuration.md)中的 `backend` 和 `store_addrs`，或 [Helm Chart 配置](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#配置-metasrv-后端存储)中的 `meta.backendStorage`。`meta.backendStorage` 只能配置一种后端，请删除原有配置。然后启动所有组件。
6. 检查 Procedure Manager 的状态，如果仍为暂停，将其恢复。