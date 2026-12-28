---
keywords: [企业版, 可观测性数据库, 时序数据库, 私有部署, BYOC, 全托管云, 边云一体]
description: GreptimeDB Enterprise 概述，包括私有部署、BYOC、全托管独立云和边云一体等部署方案，以及安全、可用性和运维能力。
---

# 企业版

GreptimeDB 企业版包含[开源版](/user-guide/overview.md)的全部功能，并增加权限控制、负载隔离、自动化运维和故障切换能力，面向大规模使用 GreptimeDB 的组织。为开源版编写的应用、采集配置和查询可以直接用于企业版。

## 部署方式

- **私有部署（On-premises）**：GreptimeDB 部署在你自己的数据中心或私有云中，由你的团队运维，Greptime 提供技术支持和升级方案。
- **BYOC（Bring Your Own Cloud）**：GreptimeDB 部署在你自己的云账号中，由 Greptime 团队运维。
- **全托管独立云**：由 Greptime 团队为你开通和运维专用环境，请[联系我们](https://greptime.cn/contactus)开通。
- **[边云一体](https://greptime.cn/product/carcloud)**：GreptimeDB Edge 在车辆等设备上存储和查询数据，并同步到云端。

采用私有部署和 BYOC 时，数据都留在你自己的环境中。

授权和技术支持见[价格页面](https://greptime.cn/pricing)，或[联系我们](https://greptime.cn/contactus)。

<AnchorAlias id="功能介绍" />

## 开源版与企业版对比

| 能力 | 开源版 | 企业版增加 |
| --- | --- | --- |
| 数据写入 | 全部[写入协议](/user-guide/protocols/overview.md)，自动建表 | Prometheus Remote Write 的 [批量写入](./release-notes/release-25_11.md#批量写入)，Greptime 内部测试中写入性能最高提升到 5 倍，客户端无需改动；按数据库设置[写入限流](./ingestion-rate-limit.md) |
| Region 均衡与拆分 | 通过命令执行[表分片](/user-guide/deployments-administration/manage-data/table-sharding.md)、[Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) 和 [Repartition](/user-guide/deployments-administration/manage-data/repartition.md) | [Region Balancer](./autopilot/region-balancer.md) 和 [Auto Repartition](./autopilot/auto-repartition.md) 根据实际负载自动执行 |
| 负载隔离 | 为读写配置不同的 [Frontend 组](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md) | 用[读副本](./read-replicas/overview.md)和 [Datanode 组](./deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md)承载重查询；[按可用区放置 Region](./deployments-administration/env-affinity-region-placement.md) |
| Compaction | 自动和[手动 compaction](/user-guide/deployments-administration/manage-data/compaction.md) | [定时 compaction](./deployments-administration/scheduled-compaction.md)，以及在独立节点上执行的[远程 compaction](./deployments-administration/deploy-on-kubernetes/remote-compaction.md) |
| WAL | [本地 WAL 和 Kafka Remote WAL](/user-guide/deployments-administration/wal/overview.md)；单机模式的[对象存储 WAL](/user-guide/deployments-administration/wal/object-store-wal.md)（实验性） | 集群模式的[对象存储 WAL](./deployments-administration/object-store-wal.md)（预览） |
| 灾难恢复 | [Region Failover、跨区域集群、备份与恢复](/user-guide/deployments-administration/disaster-recovery/overview.md) | [双活互备](./deployments-administration/disaster-recovery/overview.md)：两个节点互为备份，适合中小规模或边缘端部署，无需搭建分布式集群；自动升主的[双节点 Leader-Follower 模式](./deployments-administration/standalone-follower.md) |
| 认证 | [用户名和密码](/user-guide/deployments-administration/authentication/overview.md)、TLS | [LDAP](./deployments-administration/authentication.md) 和 [Okta SSO](./deployments-administration/sso.md) |
| 授权 | 按用户设置[只读、只写或读写权限](/user-guide/deployments-administration/authentication/static.md#权限模式) | 库表级 [RBAC 和 ACL](./user.md)，提供用户管理 API |
| 审计与防护 | [慢查询日志](/user-guide/deployments-administration/monitoring/slow-query.md) | [审计日志](./deployments-administration/monitoring/audit-logging.md)、拦截破坏性语句的 [Query Guard](./deployments-administration/query-guard.md)，以及可恢复误删表的[软删除](./soft-drop.md)（实验性） |
| 告警 | [vmalert](/user-guide/integrations/vmalert.md) 和 [Grafana](/user-guide/integrations/grafana.md) | [Trigger](./trigger.md) 在数据库内执行 SQL 规则，并发送兼容 Alertmanager 的 webhook |
| 控制台 | [Dashboard](/getting-started/installation/greptimedb-dashboard.md)，用于查询和管理数据 | [管理控制台](./console-ui.md)，提供集群与 Region 管理、[持续性能剖析](./console-ui/continuous-profiling.md)和[资源告警](./console-ui/webhook-triggers.md)；控制台中的智能体 **Greptime Onset**（预览），提供智能运维和根因分析 |
| 开放表格式 | [导出 Parquet](/reference/sql/copy.md)、[查询外部数据](/user-guide/query-data/query-external-data.md) | [Iceberg REST catalog](./iceberg.md)（早期预览），Spark、Trino、DuckDB 和 pyiceberg 可以直接从对象存储读取 GreptimeDB 的表 |

## 发布说明

- [26.05](./release-notes/release-26_05.md)
- [25.11](./release-notes/release-25_11.md)
- [25.05](./release-notes/release-25_05.md)
- [24.11](./release-notes/release-24_11.md)
