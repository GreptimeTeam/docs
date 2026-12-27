---
keywords: [企业版, 可观测性数据库, 时序数据库, BYOC, 全托管云, 边云一体]
description: GreptimeDB Enterprise 概述，包括 BYOC、全托管独立云和边云一体等部署方案，以及安全、可用性和运维能力。
---

# 企业版

GreptimeDB Enterprise 在开源可观测性数据库的基础上，增加面向企业部署的安全、可用性、运维和负载管理能力。

可选的部署方式与解决方案包括：

- **将数据库部署在你的云中 - Bring Your Own Cloud（BYOC**: 利用你自己的云基础设施来托管 GreptimeDB，提供广泛的定制和灵活性以满足你的业务需求。此服务包括对你的云资源的全面管理和强大的安全措施，以保护你的基础设施。
- **全托管的独立云**: Greptime 团队提供完全托管的专用云环境，确保最佳性能、增强的安全性和卓越的可靠性，以满足你的企业需求。
- **[边云一体解决方案](https://greptime.cn/product/carcloud)**: 用于管理从边缘设备到云的时序数据，实现整个基础设施的实时分析和洞察的全面解决方案。
- 针对物联网 (IoT)、可观测等行业的特定解决方案。

## 功能介绍

GreptimeDB Enterprise 支持开源版中的所有功能，
你可以阅读[用户指南](/user-guide/overview.md)文档以获取开源版的所有功能详情。
有关开源版和企业版之间的功能对比，请参考官网的[价格页面](https://greptime.cn/pricing)或[联系我们](https://greptime.cn/contactus)。

GreptimeDB Enterprise 包括以下高级功能，
详情描述在本章节的文档中：

- **数据库功能特性**
  - 高级 Prometheus Remote Write 和 OpenTelemetry OTLP 数据写入
  - [写入限流](./ingestion-rate-limit.md)：在单机和分布式部署中按数据库配置每秒写入行数限制。
  - [Trigger](./trigger.md)：定时查询和检测预配置的规则，可触发外部 webhook，兼容 Prometheus Alertmanager。
  - [自动分区平衡](./autopilot/region-balancer.md)：通过分区监控和迁移在 datanode 之间自动平衡负载。
  - [定时 Compaction](./deployments-administration/scheduled-compaction.md)：定期为所有物理 Region 提交 regular Compaction 请求，并提供用于人工触发和任务查询的 HTTP endpoints。
  - [读副本](./read-replicas/overview.md)：专门运行复杂的查询操作的 datanode，避免影响实时写入。
  - [Iceberg 元数据](./iceberg.md)（早期预览）：通过 Apache Iceberg REST catalog 暴露 GreptimeDB 表，使 pyiceberg、Spark、Trino、DuckDB 等引擎可以直接从对象存储读取数据。
- **管理功能**
  - [Greptime 企业版管理控制台](./console-ui.md)：加强版本的管理界面，提供更多的集群管理和监控功能。
  - [内置用户管理](./user.md)：内置 RBAC 和细粒度 ACL，确保数据安全和隔离。
  - [LDAP 认证](./deployments-administration/authentication.md)：通过基于 LDAP 的认证进行访问管理，保障系统安全。
  - [审计日志](./deployments-administration/monitoring/audit-logging.md)：记录数据库用户行为的日志。
  - [Query Guard](./deployments-administration/query-guard.md)：对所有用户（包括管理员）禁止 `DROP TABLE`、`DELETE`、`ALTER TABLE DROP COLUMN` 等破坏性操作，并拒绝跨 catalog 访问。
  - [软删除](./soft-drop.md)：防止误删表，可在保留期内从 recycle bin 中恢复表。
- **高级部署模式**
  - [基于双活互备的 DR 解决方案](./deployments-administration/disaster-recovery/overview.md)：通过高级灾难恢复解决方案确保服务不中断和数据保护。
  - [双节点 Leader-Follower 模式](./deployments-administration/standalone-follower.md)：部署支持 Leader 选举、自动升主和可选 Follower 读取的 Standalone 节点。

## 发布说明

- [26.05](./release-notes/release-26_05.md)
- [25.11](./release-notes/release-25_11.md)
- [25.05](./release-notes/release-25_05.md)
- [24.11](./release-notes/release-24_11.md)
