---
keywords: [observability 2.0, 宽事件, 统一可观测性, 三支柱, 高基数, AI agent]
description: 介绍 Observability 2.0 与宽事件、宽事件的设计方法，以及 GreptimeDB 如何同时存储宽事件与 metrics、logs、traces。
---

# Observability 2.0

Observability 2.0 是业内对一种遥测数据思路的称呼，不是产品分类。它通常指保留宽事件，让使用者不必在采集数据时就预先确定所有分析问题。

GreptimeDB 的[数据模型](./data-model.md)同时支持原生 metrics、logs、traces 和宽事件。本页只讨论通常与 Observability 2.0 相关的宽事件做法。Metrics、logs、traces 和宽事件都可以存进 GreptimeDB，可以先沿用现有信号，再逐步加入宽事件。

## 三支柱的局限

Metrics、logs、traces 最初分别建设，是因为它们回答的问题和访问方式不同：数值随时间的变化、文本检索，以及单个请求的调用路径。当一次排查需要同时用到这三类信号时，分开存放会带来三个问题：

1. **上下文分散**：信号分开存储和查询时，需要额外操作才能把告警、日志和 trace 对应起来。
2. **采集时就要确定问题**：预聚合 metrics 能高效回答已知问题，但无法找回没有记录的维度。
3. **结构丢失**：纯文本日志里往往包含有用字段，事后解析和索引的成本较高。

把三类信号放在同一个系统中，使用共同的 schema 概念和查询工具，可以消除这些边界；宽事件则与它们一起保留更多上下文。

## 宽事件

宽事件（wide event）是一条包含较多字段的结构化记录，用于描述一次操作或业务事件。它可以带有用户 ID、session ID、trace ID、请求属性等高基数字段。

### 什么是宽事件？

例如，AI agent 执行的每一步，无论是调用模型还是调用工具，都可以记录为一条事件，包含这一步所属的 session、使用的模型、token 用量、耗时和结果：

```json
{
  "timestamp": "2026-12-01T08:15:30.120Z",
  "session_id": "sess-8f3a21",
  "user_id": "u-1024",
  "agent": "support-agent",
  "step_id": 1,
  "operation": "chat",
  "model": "model-a",
  "input_tokens": 1850,
  "output_tokens": 96,
  "duration_ms": 1240,
  "outcome": "ok",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```

HTTP 请求、订单处理等业务操作也可以用同样的方式记录。

凭证、个人数据、查询参数、prompt 和请求正文应在写入前过滤或脱敏。

<AnchorAlias id="metricslogstraces-只是投影" />
<AnchorAlias id="从上下文事件派生不同视图" />

### 从宽事件派生不同视图

在这种思路下，一条宽事件可以形成多种视图：

- 按模型和时间窗口聚合成 token 用量、错误数等 metric；
- 作为包含事件详情的日志检索；
- 通过 trace ID 和 span ID 展示为 trace 或 span。

固定聚合使用原生 metrics，调用关系和延迟分析使用标准 trace 数据。

<AnchorAlias id="ai-agent-为什么需要宽事件" />

## AI Agent 为什么需要细粒度上下文

排查 AI 应用的问题，需要把模型调用、工具调用、延迟、token 用量、评估结果和应用状态联系起来。每一步都记录为事件后，把同一个 session 的事件按时间排列，就能看到 agent 的执行过程。下面的查询还原一次退款会话：

```sql
SELECT
  step_id, operation, coalesce(tool, model) AS target,
  input_tokens, output_tokens, duration_ms, outcome, error
FROM agent_events
WHERE session_id = 'sess-8f3a21'
ORDER BY timestamp;
```

```text
+---------+--------------+--------------+--------------+---------------+-------------+---------+---------+
| step_id | operation    | target       | input_tokens | output_tokens | duration_ms | outcome | error   |
+---------+--------------+--------------+--------------+---------------+-------------+---------+---------+
|       1 | chat         | model-a      |         1850 |            96 |        1240 | ok      | NULL    |
|       2 | execute_tool | get_order    |         NULL |          NULL |          85 | ok      | NULL    |
|       3 | chat         | model-a      |         2210 |            88 |        1105 | ok      | NULL    |
|       4 | execute_tool | refund_order |         NULL |          NULL |        5000 | error   | timeout |
|       5 | chat         | model-a      |         2390 |           102 |        1310 | ok      | NULL    |
|       6 | execute_tool | refund_order |         NULL |          NULL |         420 | ok      | NULL    |
|       7 | chat         | model-a      |         2560 |           140 |        1580 | ok      | NULL    |
+---------+--------------+--------------+--------------+---------------+-------------+---------+---------+
```

第一次调用 `refund_order` 在 5 秒后超时，agent 重试后成功。`session_id` 是普通的高基数列，所有用户的 session 都可以保存在同一张表中。

其他字段、留存周期，以及 prompt 和响应的脱敏规则，根据要回答的问题确定。

[表语义层](./semantic-layer.md)可以说明每张表代表的内容，让 agent 和工具不必根据列名猜测 signal type、source 或 metric type。

<AnchorAlias id="greptimedb-的-observability-20-支撑" />

## GreptimeDB 如何支持宽事件

<AnchorAlias id="统一的-tag--timestamp--field-模型" />
<AnchorAlias id="sql--promql-跨信号关联" />
<AnchorAlias id="flow-引擎从宽事件实时派生-metrics" />
<AnchorAlias id="生产验证" />

GreptimeDB 使用普通的时间索引表保存宽事件。Pipeline、SQL 和 Flow 分别处理这条路径中的不同阶段：

| 阶段 | GreptimeDB 能力 | 作用 |
| --- | --- | --- |
| 按需处理写入数据 | [Pipeline](/user-guide/logs/use-custom-pipelines.md) | 在存储前解析、转换和补充日志。 |
| 存储与分析 | 时间索引表和 SQL | 保留宽事件，用于明细查询和事后分析。 |
| 派生数据 | [Flow](/user-guide/flow-computation/overview.md) | 持续聚合写入的数据行，生成单独的 metrics 表。 |

原生 metrics、logs、traces 和原始事件可以使用不同的表，各有自己的 schema、留存策略和索引。

Pipeline 和 Flow 处理不同阶段。Pipeline 在写入时解析、转换和补充日志，输出结构化的多列数据；如果这些字段保留了一次操作或业务事件的上下文，每一行就可以作为宽事件。Flow 可以在这些事件行持续写入时进行聚合，生成供仪表板和告警使用的 metrics 表。

![日志或事件可以直接写入事件表，也可以先经过 Pipeline。事件表用 SQL 做明细分析，Flow 可以把新写入的事件聚合到指标表，供仪表盘和告警使用。](/optional-pipeline-flow.zh.svg)

例如，用 Flow 统计每个模型每分钟的调用次数和 token 用量：

```sql
CREATE FLOW agent_token_usage
SINK TO agent_token_usage_1m
AS
SELECT
  model,
  COUNT(*) AS calls,
  SUM(input_tokens) AS input_tokens,
  SUM(output_tokens) AS output_tokens,
  date_bin('1 minute'::INTERVAL, timestamp) AS time_window
FROM agent_events
WHERE operation = 'chat'
GROUP BY model, time_window;
```

已存储的事件仍可用于详细的 SQL 分析，sink 表则高效支持固定的仪表板和告警。

<AnchorAlias id="工程取舍" />

## 设计宽事件

- **根据分析需求选择字段。** 包含排障时用到的标识和属性，例如用户 ID、session ID 和 trace ID。
- **分别设置留存周期。** 原始事件用于明细查询，派生表用于长期趋势，各自设置 TTL。
- **统一传递标识。** 各服务记录相同的 trace ID 和请求 ID，字段名称和类型保持一致，事件之间才能关联。
- **固定聚合使用原生 metrics。** Counter、gauge、histogram、recording rule、仪表板和告警直接基于 metrics 表。

<AnchorAlias id="开始使用" />

## 两种采用路径

### 保留原生信号，只统一存储和查询

继续沿用现有写入协议。指标可使用 PromQL 查询，所有信号均可使用 SQL 查询；链路数据还可通过 Jaeger 兼容接口查询。各类信号分别存入 GreptimeDB 的不同表，需要跨信号分析时，再通过共同标识和 SQL 关联。这条路径对 instrumentation 和仪表板的改动较小。

可以从 [Prometheus](/user-guide/ingest-data/for-observability/prometheus.md)、[日志](/user-guide/logs/overview.md)、[OpenTelemetry](/user-guide/ingest-data/for-observability/opentelemetry.md)或 [traces](/user-guide/traces/overview.md) 开始。

### 对需要完整上下文的业务引入原始事件

把选定的业务操作或 AI 工作流记录为结构化事件。如果上下文来自日志，可以用 [Pipeline](/user-guide/logs/use-custom-pipelines.md)在写入时提取字段并转换为结构化数据。事件表用于事后分析，再通过 [Flow](/user-guide/flow-computation/overview.md) 派生 metrics，供固定的仪表板和告警使用。

两条路径可以并存：常规监控使用原生信号，需要深入排查的业务操作使用原始事件。

## 延伸阅读

- [可观测性三支柱的由来](https://greptime.cn/blogs/2026-08-11-observability-three-pillars-history) — 三类信号为什么分开存储，以及统一的几种方式
- [什么是可观测性 2.0？什么是可观测性 2.0 原生数据库？](https://greptime.cn/blogs/2025-04-24-observability2.0-greptimedb.html) — 对宽事件思路的早期介绍
- [让 Observability 更简单——GreptimeDB 统一存储架构](https://greptime.cn/blogs/2024-12-24-observability) — GreptimeDB 的统一存储模型
- [Agent 可观测性：旧瓶装新酒，还是需要新瓶？](https://greptime.cn/blogs/2025-12-11-agent-observability) — AI 应用调试需要的上下文
- [得物可观测平台架构升级：基于 GreptimeDB 的全新监控体系实践](https://greptime.cn/blogs/2025-05-06-poizon-greptimedb-observability) — 原始事件和持续聚合的生产实践
