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

从备份恢复的步骤：

1. 使用 CLI 工具恢复元数据，按照[备份和恢复](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)指南中的导入元数据步骤操作
2. 重启 GreptimeDB 集群以应用恢复的元数据。如果备份之后可能删除过表，先启动 Metasrv 并开启[恢复模式](/user-guide/deployments-administration/maintenance/recovery-mode.md)，再启动 Datanode，否则 Datanode 可能因 [`Empty region directory` 错误](/user-guide/deployments-administration/maintenance/table-reconciliation.md#empty-region-directory-错误)无法启动
3. 按照[判断是否需要设置待分配表 ID](/user-guide/deployments-administration/maintenance/sequence-management.md#判断是否需要设置待分配表-id)中的步骤，确保待分配表 ID 大于原集群已分配的所有表 ID。完成这一步之前，不要建表或恢复写入
4. 调用[表元数据修复](/user-guide/deployments-administration/maintenance/table-reconciliation.md)函数，修复表元数据不一致问题。如果在第 2 步开启了恢复模式，请保持开启，直到这一步完成。[设置待分配的表 ID](/user-guide/deployments-administration/maintenance/sequence-management.md#设置待分配的表-id)的最后一步是禁用恢复模式并恢复 Procedure Manager。修复表元数据需要 Procedure Manager，请在 leader Metasrv 上成功恢复它之后再开始修复，但等表元数据修复完成后再[禁用恢复模式](/user-guide/deployments-administration/maintenance/recovery-mode.md#禁用恢复模式)

## 迁移

我们建议在 DDL（数据定义语言）操作（即建表、删表、修改表结构等）较少的时段进行元数据迁移，以确保数据一致性并降低部分或不完整迁移的风险。

如果集群使用对象存储 WAL，请先阅读[恢复元数据快照](/enterprise/deployments-administration/object-store-wal.md#恢复元数据快照)。Region 可能无法打开，尚未 flush 的写入可能丢失。

将元数据从一个存储后端迁移到另一个存储后端的步骤：

1. [暂停元数据变更](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md)，等待正在运行的 Procedure 结束。可以用[设置待分配的表 ID](/user-guide/deployments-administration/maintenance/sequence-management.md#设置待分配的表-id)中的 `INFORMATION_SCHEMA.PROCEDURE_INFO` 查询进行确认
2. 从源存储备份元数据
3. 将元数据恢复到目标存储
4. 将 Metasrv 指向目标存储：修改 [Metasrv 配置](/user-guide/deployments-administration/manage-metadata/configuration.md)中的 `backend` 和 `store_addrs`，或 [Helm Chart 配置](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#配置-metasrv-后端存储)中的 `meta.backendStorage`。`meta.backendStorage` 只能配置一种后端，添加新后端时请删除原有配置，例如 `meta.backendStorage.etcd`
5. 重启整个 GreptimeDB 集群（所有组件）以应用恢复的元数据
6. 恢复元数据变更