---
keywords: [持续聚合, flow 管理, 单机模式, Flownode 组件, Flownode 限制]
description: 介绍单机和分布式部署中的 Flownode 如何调度和执行持续查询。
---

# Flownode

## 简介

`Flownode` 为数据库提供 Flow 计算能力。
`Flownode` 管理 `flow`，这些 `flow` 是从 `source` 接收数据并将数据发送到 `sink` 的任务。

`Flownode` 支持 `standalone`（单机）和 `distributed`（分布式）两种模式。在 `standalone` 模式下，`Flownode` 与数据库运行在同一进程中。在 `distributed` 模式下，`Flownode` 运行在单独的进程中，并通过网络与数据库通信。

从 v1.4.0-beta.1 开始，Flownode 通过[批处理模式](./batching_mode.md)运行所有 Flow，定期查询持久化的源表并将结果写入结果表。

## 组件

- **Flow Manager**: 一个负责管理所有 flow生命周期的中心组件。
- **Task Executor** 通过 `BatchingTask` 执行各个 Flow 的查询。
- **Flow Task**: 代表一个独立的、单个的数据流，包含将数据从 source 转换为 sink 的逻辑。
