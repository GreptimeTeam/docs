---
keywords: [批处理模式, Flownode, 脏窗口, EVAL INTERVAL, 持续聚合]
description: 介绍 Flownode 如何记录写入了新数据的时间窗口、调度求值，并把结果写入 sink 表。
---

# 批处理模式

<AnchorAlias id="概述" />
<AnchorAlias id="batching-mode" />

在批处理模式下，Flownode 把每个 Flow 当作针对持久化源数据的普通查询来执行，并将结果写入 sink 表。如果查询按时间窗口分组（例如使用 `date_bin`），则只查询写入了新数据的窗口。相近的窗口可能合并为一个时间范围。

源表的数据必须持久化，因此 `ttl = 'instant'` 的表不能作为源表。TQL，以及无法识别时间窗口的 SQL，需要显式设置 `EVAL INTERVAL`。语法参见[管理 Flow](/user-guide/flow-computation/manage-flow.md)。

## 架构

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
        Note over FN: 从 DirtyTimeWindows 中取出窗口
        FN->>FE: INSERT INTO sink SELECT ... WHERE <dirty windows>
        FE->>DN: 扫描源表 Region
        FE->>DN: 将结果写入 sink 表 Region
        FE-->>FN: 完成
        Note over FN: 如果查询失败，把窗口放回集合
    end
```

<AnchorAlias id="batchingengine" />
<AnchorAlias id="batchingtask" />
<AnchorAlias id="taskstate-和-dirtytimewindows" />
<AnchorAlias id="timewindowexpr" />

| 类型 | 职责 |
| --- | --- |
| [`BatchingEngine`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/engine.rs) | 管理所有 Flow 的任务，并把脏窗口通知分发给受影响的任务。 |
| [`BatchingTask`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/task.rs) | 运行一个 Flow 的循环。`TaskConfig` 保存不可变的定义，`TaskState` 保存运行时状态。 |
| [`DirtyTimeWindows`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/state.rs) | 等待重新计算的时间范围集合。 |
| [`TimeWindowExpr`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/time_window.rs) | 对 `date_bin` 等窗口表达式求值，把时间戳映射到所属窗口。 |
| [`EvalSchedule`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/flow/src/batching_mode/eval_schedule.rs) | 为设置了 `EVAL INTERVAL` 的 Flow 计算求值时间。 |

## 查询执行流程

1. Frontend 把数据写入源表的 Region 后，向 Flownode 发送 `DirtyWindowRequests`。请求中包含表 ID、时间戳或时间范围，不包含数据行。
2. `BatchingEngine` 把时间戳映射到窗口，并加入各个受影响任务的脏窗口集合。这一步不会唤醒任务。
3. 任务在下一次求值时运行：设置了 `EVAL INTERVAL` 的 Flow 按调度时间求值，其他 Flow 按轮询间隔求值，间隔由窗口大小和最小刷新间隔决定。
4. 任务从脏窗口集合中取出窗口，转换为时间谓词，例如 `(ts >= 't1' AND ts < 't2') OR (ts >= 't3' AND ts < 't4')`，加入查询后以 `INSERT INTO ... SELECT` 的形式发送给 Frontend。
5. Sink 表的键包含时间窗口，因此新结果会覆盖旧结果。
6. 如果查询失败，任务把窗口放回集合，等待后续求值。

窗口必须在查询执行之前移出集合，而不是等查询成功之后。这样，查询期间到达的写入会再次把窗口标记为脏窗口，由下一次求值处理。

TQL Flow，以及执行计划无法按脏窗口安全裁剪的定时 SQL Flow，会执行完整查询。对于这些 Flow，脏窗口集合只用来表示有待处理的数据。

脏窗口通知不保证送达：待发送的时间戳超过上限时，Frontend 会丢弃通知；RPC 失败时只记录日志。通知丢失后，对应窗口的结果可能一直是旧的，直到后续求值覆盖该窗口。
