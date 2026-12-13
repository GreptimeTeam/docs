---
keywords: [鉴权认证, 部署, 监控, Kubernetes 部署, GreptimeDB 部署, GreptimeDB 监控]
description: GreptimeDB 企业版的部署指南，包括鉴权认证、Kubernetes 部署和监控等内容。
---

# 部署与管理

在阅读本文档之前，
推荐先阅读 GreptimeDB 开源数据库版本的[部署与管理文档](/user-guide/deployments-administration/overview.md)，
其文档中涵盖了所有功能企业版同样支持。

下面章节描述的是企业版专属功能：

## 配置与部署

- [在 Kubernetes 上部署 GreptimeDB 企业版](./deploy-on-kubernetes/overview.md): 了解如何获取专用的 GreptimeDB 企业版镜像。
- [Standalone Leader-Follower 模式](./standalone-follower.md)：部署支持 Leader 选举、自动升主和可选 Follower 读取的 Standalone 节点。
- [集群模式的对象存储 WAL](./object-store-wal.md)：把集群的 WAL 存放在对象存储中（预览）。
- [LDAP 鉴权](authentication.md): 为 GreptimeDB 企业版提供增强的认证能力。
- [SSO 身份验证](./sso.md)：配置 Okta 登录、数据库用户及访问权限。
- [将 Okta 用户组映射到 GreptimeDB 角色](./okta-role-mapping.md)：根据 Okta 用户的组成员关系授予数据库权限。

## 监控

[监控](./monitoring/overview.md) 章节描述了企业版中所支持的特定指标和日志。

## 灾难恢复

[灾难恢复](./disaster-recovery/overview.md)提供了确保 GreptimeDB 企业版数据持久性和可用性的策略和最佳实践。

