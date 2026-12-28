---
title: "GreptimeDB 只读副本概述"
keywords: [企业版, 集群, 读副本, leader region, follower region]
description: GreptimeDB 企业版读副本功能概述。
---

# 概述

*读副本 (Read Replica)* 是 GreptimeDB 企业集群版中的一项重要功能，旨在提升系统的整体读写性能与可扩展性。

:::warning 注意
读副本（Follower Region）依赖[对象存储](/user-guide/deployments-administration/configuration.md#storage-options)（例如 AWS S3）。
由于 Follower Region 可能被调度到不同的 Datanode，它们必须通过对象存储共享 Region 数据；不支持仅使用本地存储的集群。

在允许查询从 Follower Region 读取之前，请确保在 Metasrv 和所有 Datanode 上启用 [GC](/user-guide/deployments-administration/manage-data/gc.md)。只有在启用 GC 时，才支持从 Follower Region 读取。
:::

在读副本机制中，客户端将数据写入写副本 (Leader Region)，随后由 Leader Region 将数据同步到 Follower Region。Follower Region 作为 Leader Region 的只读副本。通过[配置 Datanode 组](/enterprise/deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md)，可以将 Leader Region 与 Follower Region 分别部署在不同的 Datanode 节点上，读写请求能够有效隔离，避免资源争用，从而获得更平滑的读写体验：

<p align="center">
    <img src="/read-replica-overview.png" alt="read-replica-overview" width="600"/>
</p>


<AnchorAlias id="原理" />
<AnchorAlias id="数据同步" />
<AnchorAlias id="数据读取" />

## 数据新鲜度

读副本与 Leader Region 使用对象存储中相同的数据文件，增加读副本不会复制表数据。查询读副本可以读到最新写入的数据，包括尚未 flush 的数据；读取这部分数据会给 Leader Region 带来少量负载。

## 下一步

* [管理读副本](/enterprise/read-replicas/manage-read-replicas.md)
* [从读副本查询](/enterprise/read-replicas/query-read-replicas.md)
