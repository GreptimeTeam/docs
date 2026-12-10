---
keywords: [Kubernetes 部署, Operator 模式, 自动化管理, 集群部署, 单机实例, 私有云, 公有云]
description: 在 Kubernetes 上部署 GreptimeDB 企业版的概述，包括集群的安装、升级和监控等内容。
---

# 在 Kubernetes 上部署 GreptimeDB

GreptimeDB 企业版在 Kubernetes 上的部署流程与开源版基本一致，本章节将重点介绍企业版特有的部署配置和功能。

## 安装

要了解如何通过 Helm Chart 启动 GreptimeDB 企业版，请前往[安装 GreptimeDB](./installation.md) 页面。

集群 chart 和 [`greptimedb-remote-compaction` chart](https://github.com/GreptimeTeam/helm-charts/tree/main/charts/greptimedb-remote-compaction) 位于同一个 Helm 仓库。添加名为 `greptime` 的 Helm 仓库后，可使用 `greptime/greptimedb-remote-compaction` [部署 Compactor](./remote-compaction.md)，执行远程 Region Compaction 任务。

## 升级

请前往[升级 GreptimeDB](./upgrade.md) 页面了解如何升级 GreptimeDB。


