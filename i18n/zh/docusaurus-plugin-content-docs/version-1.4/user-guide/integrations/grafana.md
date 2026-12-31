---
keywords: [Grafana, 数据源, GreptimeDB 插件, Prometheus 数据源, Jaeger 数据源, MySQL 数据源, 仪表盘, 数据可视化]
description: 介绍如何将 GreptimeDB 配置为 Grafana 数据源，包括使用 GreptimeDB 数据源插件、Prometheus 数据源、Jaeger 数据源和 MySQL 数据源的方法。
---

# Grafana

GreptimeDB 服务可以配置为 [Grafana 数据源](https://grafana.com/docs/grafana/latest/datasources/add-a-data-source/)。
按要查看的内容选择数据源：

- [GreptimeDB 插件](#greptimedb-数据源插件)：用 SQL 查看指标、日志和 Trace。
- [Prometheus](#prometheus-数据源)：用 PromQL 查看指标。
- [Jaeger](#jaeger-数据源)：搜索和查看 Trace。
- [MySQL](#mysql-数据源)：使用 Grafana 内置的数据源执行 SQL。

:::tip 使用只读用户
如果 GreptimeDB 开启了认证，请为 Grafana 配置只读用户。Grafana 会以数据源中配置的用户执行所有查询，并且不会拦截修改或删除数据的 SQL 语句。未指定[权限模式](/user-guide/deployments-administration/authentication/static.md#权限模式)的 GreptimeDB 用户拥有读写权限。在用户配置文件中的用户名后添加 `:ro` 即可创建只读用户：

```
grafana:ro=<password>
```
:::

## GreptimeDB 数据源插件

[GreptimeDB 数据源插件](https://github.com/GreptimeTeam/greptimedb-grafana-datasource)专为 GreptimeDB 打造：更好地适配 GreptimeDB SQL 查询，并提供 Logs 与 Traces 查询类型（支持 OpenTelemetry 预设及自定义列映射）。基于 ClickHouse 数据源插件修改。

### 安装

该插件尚未上架 Grafana 插件市场，因此请安装未签名的压缩包，并在 `grafana.ini` 中显式放行：

```ini
[plugins]
allow_loading_unsigned_plugins = info8fcc-greptimedb-datasource
```

对应的环境变量是 `GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS`。Grafana Cloud 不接受未签名插件，请使用自建
Grafana。如果需要与自己 Grafana `root_url` 绑定的签名版本，请[联系我们](https://greptime.cn/contactus)。

在安装插件前请确保 Grafana 已经安装并运行。

你可以任选以下一种安装方式：

- 从[发布页面](https://github.com/GreptimeTeam/greptimedb-grafana-datasource/releases/latest/)下载 `info8fcc-greptimedb-datasource-unsigned.zip`，解压到你的 [grafana 插件目录](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#plugins)。
- 使用 Grafana Cli 下载并安装：
  ```shell
  grafana cli --pluginUrl https://github.com/GreptimeTeam/greptimedb-grafana-datasource/releases/latest/download/info8fcc-greptimedb-datasource-unsigned.zip plugins install info8fcc
  ```
- 使用我们 [预构建的 Grafana 镜
  像](https://hub.docker.com/r/greptime/grafana-greptimedb)，已经提前包含了
  GreptimeDB 数据源插件 `docker run -p 3000:3000
  greptime/grafana-greptimedb:latest`

注意，安装插件后可能需要重新启动 Grafana 服务器。

### Connection 配置

在 **Server address** 中填写以下地址：

```txt
http://<host>:4000
```

如果 Grafana 运行在容器中，GreptimeDB 运行在同一台机器上：使用 Docker Desktop 时填写 `http://host.docker.internal:4000`；在 Linux 上用 `--network host` 启动 Grafana 容器，并填写 `http://localhost:4000`。

GreptimeDB 开启认证时，在 **Authentication** 部分选择 **Basic authentication**，并填写用户名和密码：

- User: `<username>`
- Password: `<password>`

然后单击 Save & Test 按钮以测试连接。


### 基础查询设置

在选择任何查询类型之前，需要先配置要查询的 **Database** 和 **Table**。

| 设置项 | 说明 |
|-----------|-------------|
| **Database** | 选择数据库 |
| **Table** | 选择表 |

每个 Builder 面板都会自动包含 **Within Dashboard Time Range** 过滤条件。
这会在 SQL 中生成 `$__timeFilter("col")`，由插件展开为仪表盘当前时间范围。

![DB Table Config](/grafana/dbtable.png)

---

### Table 查询

当查询结果**不包含时间列**时，选择 `Table` 查询类型，适合展示表格数据。

| 设置项 | 说明 |
|-----------|-------------|
| **Columns** | 选择要查询的列，可多选 |
| **Filters** | 设置筛选条件 |

![Table Query](/grafana/table.png)

---

### Time Series 查询

当查询包含时间列和数值时，选择 `Time Series` 查询类型，适合按时间可视化指标。

#### 使用 `date_bin` 分桶查询

对一段时间做聚合时，可用 `date_bin` 对时序数据降采样：按时间间隔计算分桶，
并将每个时间戳映射到最近区间的起点，从而把行归入时间窗口，再对每个窗口应用
聚合或选择函数。

以下原始 SQL 查询按时间窗口汇总 `greptime_trace_v2` 表中的输入 token 数。

```sql
SELECT date_bin('$__interval', timestamp) AS time,
       SUM(span_attributes."gen_ai.usage.input_tokens"::BIGINT) AS input_tokens
FROM opentelemetry_traces
WHERE $__timeFilter(timestamp)
GROUP BY time
ORDER BY time;
```

`$__interval` 跟随 Grafana 面板间隔；`$__timeFilter` 限制仪表盘时间范围。
更多宏见 [SQL Macros](#sql-macros)。

| 设置项 | 说明 |
|:--------|:------------|
| **Time** | 选择时间列 |
| **Columns** | 选择标签列（如 `host`、`region`） |
| **Aggregates** | 对数值列使用 AVG / MAX / MIN / SUM / COUNT |
| **Group By** | 选择分组列 |
| **Filters** | 可选条件：`=`、`!=`、`>`、`<`、`LIKE`、`IN`、`IS NULL`，以及 AND/OR |

![Time Series](/grafana/series.png)

#### Multi-Frame 拆分

当查询结果包含 **时间 + 字符串 + 数值** 字段时，插件会自动将长表拆成多个 frame——每个唯一标签组合一个。Grafana 将每个 frame 渲染为图表中的独立序列。

例如，`GROUP BY host` 且有三个 host 时，会生成三个 frame（host-a、host-b、host-c），各自有独立标签和颜色。

若要避免拆分，请改用 `Table` 查询类型。

---

### Logs 查询

选择 `Logs` 查询类型以查询日志数据。

| 设置项 | 说明 |
|:--------|:------------|
| **Time** | 选择时间戳列 |
| **Message** | 选择日志内容列 |
| **Log Level** | （可选）选择日志级别列 |
| **Context Columns** | 展开日志行时额外显示的列（来自数据源配置） |

![Logs](/grafana/logs.png)

**全文搜索**：使用 `matches_term(body, 'keyword')` 进行精确词/短语匹配。

#### Logs Context 查询

根据日志行的 context 列的值进行近似时间范围查询。

* 需要先设置 context 相关的列。
![Context Config](/grafana/context2.png)
* 然后查询的时候包含 context 相关列。
![Logs Query Config](/grafana/context1.png)

---

### Traces 查询

在 GreptimeDB 插件中，选择 `Traces` 查询类型即可查看 Trace。对于 `greptime_trace_v2` 表，
可使用 Grafana 的 [Jaeger 数据源](/user-guide/query-data/jaeger.md#配置-jaeger-插件)查看 Span 及其属性。

| 主要设置项 | 对应值 |
|-----------|---------------------|
| Trace Mode | 选择 `Trace Search` 以查询 Trace 列表
| Trace Id Column | 初始值 `trace_id`
| Span Id Column | 初始值 `span_id`
| Parent Span ID Column | 初始值 `parent_span_id`
| Service Name Column | 初始值 `service_name`
| Operation Name Column | 初始值 `span_name`
| Start Time Column | 初始值 `timestamp`
| Duration Time Column | 初始值 `duration_nano`
| Duration Unit | 初始值 `nanoseconds`
| Tags Column | 可从 `greptime_trace_v1` 表中选择一个或多个打平后的 Span 属性列，例如 `span_attributes.http.request.method`。 |
| Service Tags Column | 可从 `greptime_trace_v1` 表中选择一个或多个打平后的 Resource 属性列，例如 `resource_attributes.host.name`。 |

![Traces](/grafana/traceconfig.png)

#### Attribute 自动发现

对于 `greptime_trace_v1` 表，如果 Trace ID 查询使用 `SELECT *`，插件会将以
`span_attributes.` 和 `resource_attributes.` 开头的列作为可展开的标签显示在瀑布图中。

### SQL Macros

在原始 SQL 模式下可使用这些宏。插件会将其展开为兼容 GreptimeDB 的 SQL。

#### 时间范围

| Macro | 展开为 |
|-------|-----------|
| `$__timeFilter(col)` | `"col" >= 'ISO' AND "col" <= 'ISO'` |
| `$__timeFilter_ms(col)` | 同上（毫秒精度） |
| `$__fromTime` | 开始时间的 ISO 字符串 |
| `$__toTime` | 结束时间的 ISO 字符串 |
| `$__fromTime_ms` | 开始时间的毫秒 ISO 字符串 |
| `$__toTime_ms` | 结束时间的毫秒 ISO 字符串 |

#### 时间间隔

| Macro | 展开为 |
|-------|-----------|
| `$__timeInterval(col)` | `date_bin('<interval>', col)` |
| `$__timeInterval_ms(col)` | `date_bin('<interval>', "col")`（毫秒） |
| `$__interval` | 面板间隔字面量（如 `15s`） |
| `$__interval_s` | 面板间隔秒数（如 `15`） |

#### 日期过滤

| Macro | 展开为 |
|-------|-----------|
| `$__dateFilter(col)` | `"col" >= 'YYYY-MM-DD' AND "col" <= 'YYYY-MM-DD'` |
| `$__dateTimeFilter(dc, tc)` | 日期 + 时间组合过滤 |
| `$__dt(dc, tc)` | `$__dateTimeFilter` 的别名 |

#### 特殊

| Macro | 展开为 |
|-------|-----------|
| `$__conditionalAll(condition, $var)` | `$var` 为 All 或空时展开为 `1=1`；否则原样保留 `condition`，例如 `$__conditionalAll(host IN (${host:singlequote}), $host)` |

#### 标识符引用

插件会自动为宏中的列名添加双引号。
`$__timeFilter(timestamp)` 和 `$__timeFilter("timestamp")` 都会展开为
`"timestamp" >= 'ISO1' AND "timestamp" <= 'ISO2'`。`date_bin` 函数
不会对其列参数加引号：`date_bin('15s', ts)`。

### Native Grafana 告警

插件在后端执行查询，因此面板中的同一条 SQL（含 `$__timeFilter` 等时间宏）可直接用于创建 Grafana 告警规则。

### 配置列映射

在使用 Logs 或 Traces 查询类型之前，请先在数据源设置中配置默认列名，以便 Query Builder 自动映射。
下表示例遵循 OpenTelemetry 约定；若表结构不同，可将字段映射到你自己的列名。

#### Logs 配置

| 字段 | 用途 | 示例（OTel） |
|-------|---------|----------------|
| Default log table | 默认日志表 | `opentelemetry_logs` |
| Time Column | 时间戳列 | `timestamp` |
| Log Message Column | 日志正文列 | `body` |
| Log Level Column | 日志级别列 | `severity_text` |
| Trace ID Column | 用于关联的 Trace ID | `trace_id` |
| Context Columns | 展开日志行时额外显示的列 | `scope_name`, `trace_id` |

启用 **Auto-Select Columns** 可在日志查询中自动包含这些列。

#### Traces 配置

| 字段 | 用途 | 示例（OTel） |
|-------|---------|----------------|
| Default trace table | 默认 Trace 表 | `opentelemetry_traces` |
| Trace ID Column | Trace ID | `trace_id` |
| Span ID Column | Span ID | `span_id` |
| Parent Span ID Column | Parent Span ID | `parent_span_id` |
| Service Name Column | 服务名 | `service_name` |
| Operation Name Column | Span/操作名 | `span_name` |
| Duration Time Column | 耗时值 | `duration_nano` |
| Duration Unit | 耗时列单位 | `nanoseconds` |
| Start Time Column | Span 开始时间 | `timestamp` |
| Tags Column | `greptime_trace_v1` 打平后的 Span 属性列前缀 | `span_attributes` |
| Service Tags Column | `greptime_trace_v1` 打平后的 Resource 属性列前缀 | `resource_attributes` |

#### OTel 预设

如果表遵循 OpenTelemetry 约定，可启用 **Use OTel** 并选择版本。上方所有列字段会自动填充。你可以在数据源配置和 Query Builder 面板编辑器中开关 OTel。

启用 OTel 时，预设使用 GreptimeDB 风格的小写下划线列名（例如 `trace_id` 而非 `TraceId`），因为 GreptimeDB 不保留大小写。

完整 OTel 1.29.0 列映射：

| Hint | Column |
|------|--------|
| Time | `timestamp` |
| LogLevel | `severity_text` |
| LogMessage | `body` |
| TraceId | `trace_id` |
| TraceSpanId | `span_id` |
| TraceParentSpanId | `parent_span_id` |
| TraceServiceName | `service_name` |
| TraceOperationName | `span_name` |
| TraceDurationTime | `duration_nano` |
| TraceTags | `span_attributes` |
| TraceServiceTags | `resource_attributes` |
| TraceStatusCode | `span_status_code` |
| TraceEventsPrefix | `span_events` |

### 内置仪表盘

插件内置两个仪表盘。配置好 GreptimeDB 数据源后：

1. 打开 **Connections → Data sources →** 你的 GreptimeDB 实例
2. 打开 **Dashboards** 标签页
3. 点击仪表盘旁的 **Import**

内置仪表盘：

- **GreptimeDB - OTel Min Demo**
- **GenAI Observability**

![GenAI Observability](/grafana/genai-observability.jpg)

这些仪表盘的示例数据可通过 [demo-scene](https://github.com/GreptimeTeam/demo-scene) 中的 [genai-observability](https://github.com/GreptimeTeam/demo-scene/tree/main/genai-observability) demo 写入 GreptimeDB。

## Prometheus 数据源

单击 Add data source 按钮，然后选择 Prometheus 作为类型。

在 **Connection** 部分的 **Prometheus server URL** 中填写：

```txt
http://<host>:4000/v1/prometheus
```

GreptimeDB 开启认证时，在 **Authentication** 部分选择 **Basic authentication**，并填写用户名和密码：

- User: `<username>`
- Password: `<password>`

在 **HTTP headers** 部分添加一个 header：

- Header: `x-greptime-db-name`
- Value: `<dbname>`

然后单击 Save & Test 按钮以测试连接。

有关如何使用 PromQL 查询数据，请参阅 [Prometheus 查询语言](/user-guide/query-data/promql.md)文档。

## Jaeger 数据源

使用 Jaeger 数据源在 Grafana 中搜索和查看 Trace。

单击 Add data source 按钮，然后选择 Jaeger 作为类型。

在 **Connection** 部分的 **URL** 中填写：

```txt
http://<host>:4000/v1/jaeger
```

GreptimeDB 开启认证时，在 **Authentication** 部分选择 **Basic authentication**，并填写用户名和密码：

- User: `<username>`
- Password: `<password>`

在 **HTTP headers** 部分按需添加 header：

| Header | Value |
| --- | --- |
| `x-greptime-db-name` | 存储 Trace 的数据库，默认为 `public` |
| `x-greptime-trace-table-name` | Trace 表名，默认为 `opentelemetry_traces` |

单击 Save & Test 后，打开 **Explore**，选择该数据源，并将 **Query type** 设为 **Search**。如果 **Service Name** 列表中出现你的服务，说明配置正确。Save & Test 只检查端点能否访问；如果列表为空，请检查用户名和密码、数据库以及表名。

有关如何写入和查询 Trace 数据，请参阅 [Jaeger](/user-guide/query-data/jaeger.md) 文档。

## MySQL 数据源

单击 Add data source 按钮，然后选择 MySQL 作为类型。填写以下配置，其中 **Session Timezone** 位于 **Additional settings** 中：

- Host URL: `<host>:4002`
- Database: `<dbname>`
- Username: `<username>`
- Password: `<password>`
- Session Timezone: `UTC`

然后单击 Save & Test 按钮以测试连接。

注意目前我们只能使用 raw SQL 创建 Grafana Panel。由于时间戳数据类型的区别，Grafana
的 SQL Builder 暂时无法选择时间戳字段。

关于如何用 SQL 查询数据，请参考[使用 SQL 查询数据](/user-guide/query-data/sql.md)文档。
