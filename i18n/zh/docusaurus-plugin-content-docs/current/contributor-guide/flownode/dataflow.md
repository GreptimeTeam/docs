---
keywords: [Flownode, batching mode, streaming mode, Dataflow, 脏时间窗口]
description: 介绍 Flownode 如何调度对持久化源数据的查询以及跟踪发生变化的时间窗口。
---

# 数据流

Flownode 查询持久化的源表数据并将结果写入结果表。从 v1.4.0-beta.1 开始，源表不能设置 `ttl = 'instant'`。TQL 和没有可用时间窗口的 SQL 必须显式指定 `EVAL INTERVAL`。详见 [Flow 管理](/user-guide/flow-computation/manage-flow.md)。

## Batching mode

Batching mode 复用 GreptimeDB 的查询引擎，不需要为每一行输入维护一张算子图。对于基于时间窗口的 Flow，主循环如下：

1. Source table 收到写入后，把受影响的时间窗口标记为 dirty。
2. `BatchingTask` 按求值调度或自适应轮询节奏运行，并在该次求值时收集待处理的 dirty window。标记 dirty window 不会唤醒任务。
3. 任务把这些窗口转换成时间谓词，加入 Flow 查询，再请求 Frontend 查询 source table。
4. 查询结果写入 sink table，更新已重新计算窗口对应的物化结果。
5. 成功处理的窗口从 dirty set 中移除；执行失败的工作仍可在后续调度中处理。

TQL Flow 和无法安全地按变化窗口裁剪的定时 SQL Flow 会执行完整查询，此时 dirty set 只用于标记待处理的工作。详见[批处理模式](./batching_mode.md)。

## Streaming mode

v1.4.0-beta.1 已移除流式执行器。旧版部署请参阅[迁移流式 Flow](/user-guide/deployments-administration/upgrade.md#迁移流式-flow)。
