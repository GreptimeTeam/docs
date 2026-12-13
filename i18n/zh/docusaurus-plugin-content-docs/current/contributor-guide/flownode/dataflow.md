---
keywords: [Flownode, batching mode, Dataflow, 脏时间窗口]
description: 介绍 Flownode 如何调度对持久化源数据的查询以及跟踪发生变化的时间窗口。
---

# 数据流

Flownode 查询持久化的源表数据并将结果写入结果表。源表不能设置 `ttl = 'instant'`。TQL 和没有可用时间窗口的 SQL 必须显式指定 `EVAL INTERVAL`。详见 [Flow 管理](/user-guide/flow-computation/manage-flow.md)。

## Batching mode

Batching mode 复用 GreptimeDB 的查询引擎，不需要为每一行输入维护一张算子图。

```mermaid
sequenceDiagram
    participant C as Client
    participant FE as Frontend
    participant DN as Datanode
    participant FN as Flownode
    C->>FE: INSERT 写入源表
    FE->>DN: 将数据行写入源表 Region
    FE-)FN: DirtyWindowRequests（仅含 table_id、时间戳或时间范围，不含数据行）
    Note over FN: BatchingEngine 通过 TimeWindowExpr<br/>将时间戳映射到窗口并加入 DirtyTimeWindows
    loop 每次求值（EVAL INTERVAL 或自适应轮询）
        FN->>FE: INSERT INTO sink SELECT ... WHERE <dirty windows>
        FE->>DN: 扫描源表 Region
        FE->>DN: 将结果写入目标表 Region
        FE-->>FN: 完成
        Note over FN: 清除已处理窗口，失败的窗口保留为 dirty
    end
```

对于基于时间窗口的 Flow，主循环如下：

1. 将数据行写入源表 Region 后，Frontend 异步向 Flownode 发送 `DirtyWindowRequests`（只包含表 ID 和时间戳或时间范围，不包含数据行），将受影响的时间窗口标记为 dirty。
2. `BatchingTask` 按求值调度或自适应轮询节奏运行，并在该次求值时收集待处理的 dirty window。标记 dirty window 不会唤醒任务。
3. 任务把这些窗口转换成时间谓词，加入 Flow 查询，再请求 Frontend 查询 source table。
4. 查询结果写入 sink table，更新已重新计算窗口对应的物化结果。
5. 成功处理的窗口从 dirty set 中移除；执行失败的工作仍可在后续调度中处理。

Frontend 发往 Flownode 的脏窗口通知是尽力而为（best-effort）的：当待处理的时间戳数量超过上限时通知会被丢弃，发往 Flownode 的 RPC 失败也只会记录日志。一旦通知丢失或失败，对应的时间窗口就不会被标记为 dirty，也不会自动重新计算。

TQL Flow 和无法安全地按变化窗口裁剪的定时 SQL Flow 会执行完整查询，此时 dirty set 只用于标记待处理的工作。详见[批处理模式](./batching_mode.md)。
