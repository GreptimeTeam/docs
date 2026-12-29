---
keywords: [Flownode, 持续聚合, Flow, 批处理模式]
description: 介绍 Flownode 在 GreptimeDB 集群中的作用、组成部分和代码位置。
---

# Flownode

<AnchorAlias id="简介" />

Flownode 负责[持续聚合](/user-guide/flow-computation/overview.md)。每个 Flow 是一条针对源表的查询，结果写入 sink 表。Flownode 不保存表数据，查询和写入都交给 Frontend 执行。

单机模式下，Flownode 与其他组件运行在同一进程中。集群模式下，它是独立的进程，通过 gRPC 通信。

所有 Flow 都以[批处理模式](./batching_mode.md)运行：Flownode 定期查询源表，再把结果写入 sink 表。

## 组件

- `FlownodeEngine` 接收创建、删除、flush 等 Flow 请求，并转交给批处理引擎。
- `BatchingEngine` 管理运行中的 Flow，并记录哪些时间窗口写入了新数据。
- `BatchingTask` 在各自的循环中执行一个 Flow 的查询。
- 心跳任务向 Metasrv 上报节点和 Flow 的状态。

代码位于 [`src/flow`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/flow)。Flow 的元数据以及创建和删除流程位于 [`src/common/meta`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/common/meta)。
