---
keywords: [语义层, 表语义, 语义图, 实体, 关系, 可观测性元数据]
description: GreptimeDB 语义层概览——表语义选项与派生的实体图。
---

# 语义层

:::warning
语义层目前处于实验阶段，未来版本可能发生变化。本章描述的表选项、表名和列名尚未纳入兼容性保证。未配置语义元数据的表行为不变；语义层是可选功能。
:::

语义层用机器可读的方式描述 GreptimeDB 所存的数据，由两部分组成，都用普通 SQL 查询。背景介绍见基础概念中的[语义层](/user-guide/concepts/semantic-layer.md)。

**[表语义](./table-semantics.md)。** `greptime.semantic.*` 表选项记录一张表所存的遥测信号、写入它的接入来源，以及 instrument 类型、单位等信号特定的元数据。支持的接入路径在建表时写入，你也可以用 DDL 设置。[`information_schema.table_semantics`](/reference/sql/information-schema/table-semantics.md) 列出所有带这些选项的表。

**[语义图](./semantic-graph.md)。** `greptime_private.semantic_entities` 和 `greptime_private.semantic_relationships` 暴露遥测数据描述的实体以及它们之间的关系。两张表都在查询时派生，数据来自各表携带的实体声明和内置约定，除人工声明的边以外不物化任何内容。哪些数据无需配置即可进入图、其余如何声明，见[声明实体与关系](./declaring-entities.md)。

## 无需配置即可获得的内容

| 数据 | 得到的内容 |
| --- | --- |
| OTLP traces | trace 表上的表语义；`service`、`service.instance`、`host`、`container`、`k8s.pod`、`k8s.node`、`k8s.container` 实体；service 之间带 RED 指标的 `calls` 边 |
| OTLP metrics 和 logs | 各表上的表语义 |
| Prometheus remote write | 各表上的表语义；来自白名单内 kube-state-metrics 和 `target_info` 描述性指标的实体与包含关系边 |
| InfluxDB、OpenTSDB、Loki、Elasticsearch | 各表上的表语义 |

其余的表需要声明后才会进入图。

## 语义图的派生过程

语义图的两张表是计算出来的，不是存储的。扫描它们时，会枚举实体声明、为每张声明表构建查询计划，并在已有的遥测数据上执行。只有人工声明的边是持久化的，存放在 `greptime_private.semantic_relationships_declared`。

```mermaid
flowchart TB
    subgraph SRC["你自己的遥测表"]
        direction LR
        T1["otel_traces<br/>接入时写入声明"]
        T2["kube_pod_info<br/>内置约定"]
        T3["app_metrics<br/>DDL 中声明"]
    end

    DECL["semantic_relationships_declared<br/>持久化，由你写入"]
    DER["查询时派生<br/>以调用者身份执行，<br/>受 observed_at 窗口约束"]
    RES["取截至窗口上界的最新 revision<br/>按有效期过滤<br/>重算时间列"]

    subgraph OUT["计算表，只读"]
        direction LR
        E["semantic_entities"]
        R["semantic_relationships"]
    end

    SRC --> DER
    DECL --> RES
    DER --> E
    DER --> R
    RES --> R
```

这是因为 GreptimeDB 用同一个引擎存储 metrics、logs 和 traces：服务调用图是 trace 表的自连接，把实体和它的遥测数据关联起来是同库内的 join，两者都不需要第二份存储。

由此带来三个结果：

- 实体在第一行数据落库的那一刻就出现。写入时不需要额外建索引，没有物化延迟，也不存在需要与源数据保持同步的副本。
- 派生以发起查询的用户身份执行。调用者读不到的源表会被排除在结果之外；查询语义图不会扩大调用者的可见范围。
- 每次扫描都会对源表做实际计算，计算量由查询的时间窗口决定。完全不带 `observed_at` 谓词时取最近一小时；带了谓词但取不到下界的查询会被拒绝，而不是扫描全部历史。

边是有时间范围的事实，不是当前状态。派生边覆盖一个 60 秒窗口，因此"当前拓扑"是对最近若干窗口的查询；实体或边一旦不再产生遥测数据就不再出现，不需要额外的过期机制。人工声明的边覆盖的则是你给定的有效期，保留到你删除它，或该行随 TTL 过期。

## 解读查询结果

- `calls` 边上的 RED 指标描述的是实际观测到的 span 配对。在 trace 采样下，计数会低于真实流量；只有当采样与状态、耗时无关时，错误率才有代表性。
- 图的连通程度取决于各张表共享的标识值。两张表用不同的值指代同一个 service，就会得到两个节点。设置了 `service.namespace` 时，默认配置下就会出现这种情况：trace 给出的是服务名本身，Prometheus 风格的描述性指标给出的是 `<namespace>/<name>`。
- `semantic_entities` 每个窗口、每张贡献表返回一行。查询时用 `SELECT DISTINCT entity_type, entity_id` 去重。
- 在非常大的 trace 表上，读时派生每次扫描的开销都高于预先物化的拓扑。
