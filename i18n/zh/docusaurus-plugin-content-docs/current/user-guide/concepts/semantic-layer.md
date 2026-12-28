---
keywords: [语义层, 语义图, 实体, 关系, 可观测性元数据, MCP, AI agent, OpenTelemetry, 信号类型]
description: 介绍语义层——表语义元数据，以及 GreptimeDB 向下游工具暴露的派生实体图。
---

# 语义层

:::warning
语义层目前处于实验阶段，未来版本可能发生变化。未配置语义元数据的表行为不变；语义层是可选功能。
:::

语义层描述 GreptimeDB 所存数据的可观测性含义，让 LLM agent、告警与仪表盘生成器、[MCP server](/user-guide/integrations/mcp.md) 和 ETL 流水线等下游工具不必从列名推断。它由两部分组成：

- **表语义**记录单张表代表什么：遥测信号类型、接入来源，以及 metric 单位、instrument 类型等信号特定的元数据。
- **语义图**记录遥测数据描述的对象：行所描述的实体（service、host、pod、container、AI agent）以及它们之间的关系（哪个 service 调用哪个、哪个 pod 运行在哪个节点上）。

选项词汇表、两张表的 schema 和查询写法在[语义层用户指南](/user-guide/semantic-layer/overview.md)。

## 为什么需要它

写入协议携带的信息不只是每行的数值。例如，OTLP 会声明指标的单位，以及计数器是否为累积值，这些信息在表的列中看不到。

跨表的事实同样是隐含的。一个 service 的指标、span 和日志分别落在不同的表里，只有通过相同的列值，才能看出它们描述的是同一个 service，或者这个 service 调用了另一个 service。

语义层把这两类信息都记录下来。告警生成器可以区分速率和绝对值，仪表盘生成器可以按信号类型选择图表，agent 可以在同一个查询引擎内从告警的 service 找到它的依赖，再取这些依赖的遥测数据。

## 工作原理

两部分都使用现有的 SQL 接口，不增加协议或 DDL 关键字。

1. **`greptime.semantic.*` 表选项**与 `ttl`、`table_data_model` 等选项一起保存表身份、写入元数据和实体身份。支持的接入路径会自动写入，你也可以用 `CREATE TABLE ... WITH (...)` 或 `ALTER TABLE ... SET` 设置。
2. **[`information_schema.table_semantics`](/reference/sql/information-schema/table-semantics.md)** 是这些选项、以及由它们解析出的实体声明的查询入口。
3. **`greptime_private.semantic_entities` 和 `greptime_private.semantic_relationships`** 以两张只读表的形式暴露语义图。

## 实体与关系

**实体**是遥测数据所描述的对象：service、service instance、host、container、Kubernetes 的 pod、node、workload、service，以及 AI agent、model、tool。一张表声明它的行描述了哪些实体，以及哪些列标识每个实体。两张表只要标识值相同，描述的就是同一个实体：一个 service 从 trace 和从 metric 进入图后仍是同一个节点。

**关系**是两个实体之间带类型、有方向、在某个时间窗口内成立的边：`calls`、`runs_on`、`contains`、`part_of`、`depends_on`、`uses`、`invokes`。每条边都记录来源方式和置信度，调用边还带有请求数、错误数和耗时。

<AnchorAlias id="限制" />

## 读时派生

每次查询时，GreptimeDB 根据已存储的遥测数据计算语义图。新服务写入第一行数据后就会出现在图中，也不需要另一套存储。计算过程和结果的解读方法见[用户指南](/user-guide/semantic-layer/overview.md#语义图的派生过程)。

## 对 agent 的影响

[Agent RCA Bench](https://rca-bench.greptime.com/#zh) 把语义层作为独立的一组接口来测量，底层与仅使用 SQL 和 PromQL 的一组基于相同的 GreptimeDB 表。

在服务与依赖类故障上，它是三种接口中准确率最高的：带语义层 120 次中 112 次正确，同样的表不带语义层是 120 次中 106 次，Prometheus、Loki、Tempo 三个独立后端是 120 次中 85 次。启用语义层后没有模型的准确率下降，6 个模型中有 4 个上升。

端到端排查上，14 个 case 的样本量不足以区分两组 GreptimeDB 接口。[完整报告](https://github.com/GreptimeTeam/agent-rca-bench/blob/main/REPORT.md)公开了测量协议和逐次运行数据。

## 下一步

- **[语义层用户指南](/user-guide/semantic-layer/overview.md)**——选项、两张表和查询写法。
- [声明实体与关系](/user-guide/semantic-layer/declaring-entities.md)——哪些数据无需配置即可进入图，其余的如何声明。
- [`information_schema.table_semantics`](/reference/sql/information-schema/table-semantics.md)、[`semantic_entities`](/reference/sql/greptime-private/semantic-entities.md)、[`semantic_relationships`](/reference/sql/greptime-private/semantic-relationships.md)——列定义参考。
