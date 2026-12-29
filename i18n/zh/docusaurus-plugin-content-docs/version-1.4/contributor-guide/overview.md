---
keywords: [架构, 关键概念, 数据处理, 组件交互, 数据库]
description: 介绍 GreptimeDB 的架构、关键概念和工作原理，包括各组件的交互方式和数据处理流程。
---

# 贡献者指南

本指南面向 GreptimeDB 贡献者，介绍理解内部实现所需的设计机制。从源码构建和运行参见[快速开始](/contributor-guide/getting-started.md)。提交要求（CLA、license header、代码格式，以及 PR 必须通过的检查）以源码仓库的 [CONTRIBUTING.md](https://github.com/GreptimeTeam/greptimedb/blob/main/CONTRIBUTING.md) 为准。

## 架构

有关 GreptimeDB 的架构和组件，请参阅用户指南中的 [架构](/user-guide/concepts/architecture.md) 文档。

有关每个组件的更多详细信息，请参阅以下指南：

- [frontend][1]
- [datanode][2]
- [metasrv][3]
- [flownode][4]

[1]: /contributor-guide/frontend/overview.md
[2]: /contributor-guide/datanode/overview.md
[3]: /contributor-guide/metasrv/overview.md
[4]: /contributor-guide/flownode/overview.md

## 代码入口

源码是一个 Cargo workspace。各模块可以从以下 crate 开始阅读：

| 模块 | `src/` 下的 crate |
| --- | --- |
| 协议服务端与请求处理 | [`servers`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/servers), [`frontend`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/frontend) |
| 语句执行、写入和 DDL 入口 | [`operator`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/operator) |
| 查询规划、优化和分布式执行 | [`query`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/query), [`promql`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/promql) |
| 分区规则与 Region 裁剪 | [`partition`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/partition) |
| Region server 与 Region engine 接口 | [`datanode`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/datanode), [`store-api`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/store-api) |
| 存储引擎 | [`mito2`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/mito2), [`metric-engine`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/metric-engine), [`file-engine`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/file-engine) |
| 索引及其文件容器 | [`index`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/index), [`puffin`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/puffin) |
| WAL | [`log-store`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/log-store) |
| 集群管理、Region 分布与故障转移 | [`meta-srv`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/meta-srv) |
| 元数据键、DDL procedure 与 procedure 框架 | [`common/meta`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/common/meta), [`common/procedure`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/common/procedure) |
| 持续聚合 | [`flow`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/flow) |
| Pipeline 解析与转换 | [`pipeline`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/pipeline) |

设计提案保存在 [`docs/rfcs`](https://github.com/GreptimeTeam/greptimedb/tree/main/docs/rfcs)。RFC 记录的是提案通过时的设计，实际行为以代码为准。

## 需要保持的不变量

修改以下部分时，测试需要覆盖对应的不变量：

- **写入顺序**：变更先追加到 WAL，再写入 memtable。只有记录了新 SST 文件的 manifest 变更持久化之后，对应的 WAL 日志才可以废弃。参见[预写日志](/contributor-guide/datanode/wal.md)。
- **文件不可变**：SST 文件不会原地修改。Flush 和 compaction 写出新文件，再通过 manifest 变更使其生效。
- **裁剪不丢数据**：Region、文件、row group 和索引的裁剪可以多保留不匹配的数据，但不能丢掉可能匹配的数据。
- **元数据变更**：集群中的 DDL、Region 迁移等多步骤变更以持久化 procedure 执行，Metasrv 重启后每一步都可以重试。
- **兼容性**：新版本必须能够读取旧版本写入的元数据、WAL 日志和 SST 文件，并在滚动升级期间与旧版本节点互通 RPC。兼容性测试参见[测试](/contributor-guide/tests/overview.md)。

## 调试运行中的实例

- [跨节点追踪请求](/contributor-guide/how-to/how-to-trace-greptimedb.md)
- [在运行时调整日志级别](https://github.com/GreptimeTeam/greptimedb/blob/main/docs/how-to/how-to-change-log-level-on-the-fly.md)
- [CPU 性能分析](https://github.com/GreptimeTeam/greptimedb/blob/main/docs/how-to/how-to-profile-cpu.md)和[内存分析](https://github.com/GreptimeTeam/greptimedb/blob/main/docs/how-to/how-to-profile-memory.md)
- [使用 tokio-console 查看异步任务](/contributor-guide/how-to/how-to-use-tokio-console.md)
- [阅读 `EXPLAIN ANALYZE VERBOSE` 中的扫描指标](/contributor-guide/datanode/scan-metrics.md)，以及 [Region 扫描基准测试](/contributor-guide/how-to/how-to-benchmark-region-scans.md)

## 补充参考

[DeepWiki](https://deepwiki.com/GreptimeTeam/greptimedb) 提供了自动生成的 GreptimeDB 源码导读，可用于了解不熟悉的模块。它属于辅助资料；涉及具体版本的行为时，仍应以对应源码为准。
