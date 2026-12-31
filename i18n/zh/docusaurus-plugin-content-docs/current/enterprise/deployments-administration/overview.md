---
keywords: [鉴权认证, 部署, 监控, Kubernetes 部署, GreptimeDB 部署, GreptimeDB 监控]
description: GreptimeDB 企业版的部署指南，包括鉴权认证、Kubernetes 部署和监控等内容。
---

# 部署与管理

GreptimeDB 企业版支持开源版[部署与管理](/user-guide/deployments-administration/overview.md)文档中的全部功能。本章介绍企业版增加的能力。

<AnchorAlias id="配置与部署" />

## 安装与升级

- [在 Kubernetes 上部署 GreptimeDB 企业版](./deploy-on-kubernetes/overview.md)：获取镜像、配置许可证，并用 Helm 启动集群。
- [升级 GreptimeDB 企业版](./deploy-on-kubernetes/upgrade.md)：检查兼容性，升级集群和企业版 Dashboard，以及回滚。
- [Standalone Leader-Follower 模式](./standalone-follower.md)：部署支持 Leader 选举、自动升主和可选 Follower 读取的单机版节点。

## 存储与负载分布

- [Datanode 组](./deploy-on-kubernetes/configure-datanode-groups.md)：将不同负载分配到不同的 Datanode。
- [基于环境亲和性的 Region 放置](./env-affinity-region-placement.md)：新建表的 Region 与发起建表的 Frontend 位于同一可用区。
- [在 Kubernetes 上部署 Compactor](./deploy-on-kubernetes/remote-compaction.md)：在专用节点上执行 Region Compaction。
- [在 Kubernetes 上部署 Cache Server](./deploy-on-kubernetes/cache-server.md)：部署企业版 Cache Server，并在 Datanode 或 Frontend 上开启远程缓存客户端。
- [定时 Compaction](./scheduled-compaction.md)：在固定的维护时段执行 Compaction。
- [集群模式的对象存储 WAL](./object-store-wal.md)（预览）：将集群的 WAL 存放在对象存储中，另见其[告警与处理手册](./object-store-wal-runbooks.md)。

## 安全

- [LDAP 鉴权](./authentication.md)：使用 LDAP 目录验证数据库用户。
- [SSO 身份验证](./sso.md)：配置 Okta 登录、数据库用户及访问权限。
- [将 Okta 用户组映射到 GreptimeDB 角色](./okta-role-mapping.md)：根据 Okta 用户组授予数据库权限。
- [Query Guard](./query-guard.md)：拦截 `DROP TABLE`、`TRUNCATE TABLE` 等破坏性语句。
- [审计日志](./monitoring/audit-logging.md)：记录用户执行的语句。

## 监控

- [监控](./monitoring/overview.md)：检查数据库状态，监控企业版指标和日志。

<AnchorAlias id="灾难恢复" />

## 备份与灾难恢复

- [备份](./backup.md)：备份元数据和数据库。
- [灾难恢复](./disaster-recovery/overview.md)：选择灾难恢复方案，包括双活互备（适合中小规模或边缘端）。
