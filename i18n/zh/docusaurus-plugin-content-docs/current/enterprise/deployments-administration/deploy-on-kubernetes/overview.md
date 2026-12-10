---
keywords: [Kubernetes 部署, Operator 模式, 自动化管理, 集群部署, 单机实例, 私有云, 公有云]
description: 在 Kubernetes 上部署 GreptimeDB 企业版的概述，包括集群的安装、升级和监控等内容。
---

# 在 Kubernetes 上部署 GreptimeDB

GreptimeDB 企业版在 Kubernetes 上的部署流程与开源版基本一致，本章节将重点介绍企业版特有的部署配置和功能。

## 安装

要了解如何通过 Helm Chart 启动 GreptimeDB 企业版，请前往[安装 GreptimeDB](./installation.md) 页面。

如需远程执行 Region 合并任务，可使用 Greptime 官方提供的 [`greptimedb-remote-compaction` chart](https://github.com/GreptimeTeam/helm-charts/tree/main/charts/greptimedb-remote-compaction) 部署 Compactor。它与集群 chart 发布在同一个 Helm 仓库。将仓库添加为 `greptime` 后，即可在安装命令中使用 `greptime/greptimedb-remote-compaction`。具体步骤见[部署 Compactor](./remote-compaction.md)。

## 升级

请前往[升级 GreptimeDB](./upgrade.md) 页面了解如何升级 GreptimeDB。


