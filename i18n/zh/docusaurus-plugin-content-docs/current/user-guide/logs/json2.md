---
keywords: [JSON2, JSON, logs, structured logs, type hints, json_get]
description: 介绍 GreptimeDB 中 JSON2 类型的使用方式，包括建表、type hint、子路径索引、JSON 字段读取以及当前限制。
---

# JSON2 类型

JSON2 是 GreptimeDB 为日志和半结构化数据设计的 JSON 类型。 它会将 JSON 中的字段
以结构化、列式的方式存储，使常用字段能够像普通列一样被高效读取、过滤和聚合，同时
保留 JSON 对动态结构的表达能力。

:::note
JSON2 目前处于 Beta 阶段，部分功能仍在持续完善中。
:::

## 快速入门

下面的示例创建一张 API 访问日志表，写入几条请求日志，并查询 JSON2 中的字段。固定
字段放在普通列中，结构可能变化但经常查询的字段放在 JSON2 列 `attrs` 中。

### 创建表

在建表时，可以使用 `JSON2` 类型声明 JSON2 列。JSON2 列既可用于 append-only 表，也可
用于非 append-only 表。非 append-only 表支持 `last_row`（默认值）和 `last_non_null`
两种 merge mode。JSON2 列不能用作主键。

在 `last_non_null` 模式下，GreptimeDB 将 JSON2 列作为整体值合并，而不是逐个合并 JSON
路径。较新的 JSON object 会完整替换之前的 object；只有 SQL `NULL` 才允许保留之前的
非 `NULL` object。空 object 是非 `NULL` 值，因此会替换之前的 object。

```sql
CREATE TABLE application_logs (
    ts TIMESTAMP TIME INDEX,
    app_name STRING,
    log_level STRING,
    `message` STRING,
    attrs JSON2,
) WITH (
    'append_mode' = 'true'
);
```

### 写入 JSON 数据

写入 JSON2 列时，可以写入 JSON object，包括空对象（`{}`）。SQL `NULL` 和省略
JSON2 列也可以正常写入，且两者与空对象的语义不同。目前不支持以 array、标量 JSON
值或 JSON literal `null` 作为 root。下面的数据包含一次成功请求、一次慢请求和一次
失败请求：

```sql
INSERT INTO application_logs
VALUES
    (
        '2026-12-01 00:00:01',
        'checkout',
        'INFO',
        'request completed',
        '{"trace_id":"8f3a1c","user":{"id":1001,"name":"Alice"},"http":{"method":"POST","path":"/v1/orders","status":200},"items":[{"name":"book"}],"latency_ms":42.8}'
    ),
    (
        '2026-12-01 00:00:02',
        'checkout',
        'WARN',
        'slow request',
        '{"trace_id":"8f3a1d","user":{"id":1002,"name":"Bob"},"http":{"method":"POST","path":"/v1/orders","status":200},"items":[{"name":"pen"}],"latency_ms":386.4}'
    ),
    (
        '2026-12-01 00:00:03',
        'checkout',
        'ERROR',
        'request failed',
        '{"trace_id":"8f3a1e","user":{"id":1003},"http":{"method":"POST","path":"/v1/orders","status":500},"items":[{"name":"notebook"}],"latency_ms":71.2,"error":true}'
    );
```

自定义 pipeline 也可以在 transform 配置中使用 `type: json2` 写入 JSON2 列。 支持
的 type hint 选项请参考
[pipeline 配置](/reference/pipeline/pipeline-config.md#type-字段)。

### 查询 JSON 字段

可以直接通过点号路径读取 JSON2 中的字段：

```sql
SELECT
    ts,
    app_name,
    attrs.trace_id AS trace_id,
    attrs.user.name AS user_name,
    attrs.http.status AS status,
    attrs.latency_ms AS latency_ms,
    attrs.error AS error
FROM application_logs
ORDER BY ts;
```

查询结果如下：

| ts | app_name | trace_id | user_name | status | latency_ms | error |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-01 00:00:01 | checkout | 8f3a1c | Alice | 200 | 42.8 | NULL |
| 2026-12-01 00:00:02 | checkout | 8f3a1d | Bob | 200 | 386.4 | NULL |
| 2026-12-01 00:00:03 | checkout | 8f3a1e | NULL | 500 | 71.2 | true |

也可以直接查询完整的 JSON2 值：

```sql
SELECT ts, attrs
FROM application_logs
ORDER BY ts;
```

也可以使用 JSON 函数直接指定返回类型：

```sql
SELECT
    json_get(attrs, 'http.path')::STRING AS path,
    json_get(attrs, 'http.status')::BIGINT AS status,
    json_get(attrs, 'latency_ms')::DOUBLE AS latency_ms,
    json_get(attrs, 'error')::BOOLEAN AS error
FROM application_logs
WHERE json_get(attrs, 'http.status')::BIGINT >= 500
    OR json_get(attrs, 'latency_ms')::DOUBLE > 300
ORDER BY ts;
```

查询结果如下：

| path | status | latency_ms | error |
| --- | --- | --- | --- |
| /v1/orders | 200 | 386.4 | NULL |
| /v1/orders | 500 | 71.2 | true |

你也可以对字段做聚合，例如统计每个 API 路径的请求量、错误数和平均延迟：

```sql
SELECT
    json_get(attrs, 'http.path')::STRING AS path,
    COUNT(*) AS requests,
    SUM(CASE WHEN json_get(attrs, 'error')::BOOLEAN THEN 1 ELSE 0 END) AS errors,
    ROUND(AVG(json_get(attrs, 'latency_ms')::DOUBLE), 1) AS avg_latency_ms
FROM application_logs
GROUP BY json_get(attrs, 'http.path')::STRING;
```

查询结果如下：

| path | requests | errors | avg_latency_ms |
| --- | --- | --- | --- |
| /v1/orders | 3 | 1 | 166.8 |

<AnchorAlias id="语法" />

## JSON2 列配置

### JSON 字段 Type hint

JSON2 支持使用 type hint 为指定的子路径声明确定的数据类型。对于类型已知且稳定、
需要频繁查询的子路径，建议使用 type hint。这些子路径会按指定类型存储，从而获得接
近普通列的查询性能。JSON2 还会在写入时校验这些子路径的值。Type hint 是可选的。对
于未声明 type hint 的子路径，JSON2 会根据写入列中的值推断其类型。

声明 type hint 的语法如下：

```sql
json_column JSON2 (
    path.to.field DATA_TYPE [INVERTED INDEX]
        [SKIPPING INDEX [WITH (option = value, ...)]]
        [FULLTEXT INDEX [WITH (option = value, ...)]]
)
```

Type hint 的路径使用点号分隔，例如 `user.id` 对应 JSON 中的
`{"user":{"id":...}}`。

如果某个 JSON key 本身包含点号，需要用双引号包住该路径段。 例如 `"service.name"`
表示读取 root object 中名为 `service.name` 的 key，而不是读取 `service.name` 这
条嵌套路径。

当前 type hint 支持以下类型：

- `STRING`
- `BIGINT` / `INT64`
- `BIGINT UNSIGNED` / `UINT64`
- `DOUBLE` / `FLOAT64`
- `BOOLEAN`

Type hint 路径始终允许为空：写入的 JSON 中该路径可以缺失或为 `null`。
缺失的字段会规范化为 JSON `null`。不支持显式配置 `NULL`、`NOT NULL` 或 `DEFAULT`。

可以直接在 `CREATE TABLE` 语句中声明 type hint。下面展示另一种创建
`application_logs` 表的方式，为 `attrs` 列中经常查询的子路径定义 type hint：

```sql
CREATE TABLE application_logs (
    ts TIMESTAMP TIME INDEX,
    app_name STRING,
    log_level STRING,
    `message` STRING,
    attrs JSON2 (
        trace_id STRING,
        user.id BIGINT,
        user.name STRING,
        http.method STRING,
        http.path STRING,
        http.status BIGINT,
        latency_ms DOUBLE,
        error BOOLEAN
    )
) WITH (
    'append_mode' = 'true'
);
```

#### 子路径倒排索引

可以为声明了 type hint 的 JSON 子路径创建倒排索引。对于经常用于过滤的子路径，
可以在类型后添加 `INVERTED INDEX` 来启用。索引需要逐路径显式声明；仅声明
type hint 或自动展开路径不会自动创建索引。

下面是一个建表示例：

```sql
CREATE TABLE indexed_logs (
    ts TIMESTAMP TIME INDEX,
    attrs JSON2 (
        service.name STRING INVERTED INDEX,
        http.status BIGINT INVERTED INDEX
    )
) WITH ('append_mode' = 'true');
```

上述建表语句为 `attrs` 中的 `service.name` 和 `http.status` 两个子路径创建
倒排索引。

在 `WHERE` 条件中，可以通过点号语法或 `json_get` 读取这些子路径，并利用倒排索引
加速过滤，无需显式指定索引。例如：

```sql
SELECT * FROM indexed_logs
WHERE attrs.service.name = 'api' AND attrs.http.status >= 500;

SELECT * FROM indexed_logs
WHERE json_get(attrs, 'http.status') IN (400, 404, 500);
```

倒排索引支持等值、范围、`BETWEEN`、`IN` 和字符串正则匹配 `~` 等过滤条件。

#### 子路径跳数索引

在 type hint 后添加 `SKIPPING INDEX`，可以加速该路径上的等值和 `IN` 过滤，
例如查找指定服务或状态码的日志。

```sql
CREATE TABLE skipping_logs (
    ts TIMESTAMP TIME INDEX,
    attrs JSON2 (
        service.name STRING SKIPPING INDEX,
        http.status BIGINT SKIPPING INDEX
    )
) WITH ('append_mode' = 'true');

SELECT * FROM skipping_logs WHERE attrs.service.name = 'api';

SELECT * FROM skipping_logs
WHERE json_get(attrs, 'http.status') IN (400, 404, 500);
```

配置选项和使用详情见[跳数索引](/user-guide/manage-data/data-index.md#跳数索引)。

#### 子路径全文索引

在 `STRING` 类型的 type hint 后添加 `FULLTEXT INDEX`，可以加速该路径上的
文本搜索，例如查找日志中的错误信息。全文索引仅支持 `STRING` 类型的 type hint。

```sql
CREATE TABLE fulltext_logs (
    ts TIMESTAMP TIME INDEX,
    attrs JSON2 (
        message STRING FULLTEXT INDEX
    )
) WITH ('append_mode' = 'true');

SELECT * FROM fulltext_logs WHERE matches_term(attrs.message, 'error');

SELECT * FROM fulltext_logs
WHERE matches_term(json_get(attrs, 'message'), 'error');
```

查询语法和匹配规则见[全文搜索](/user-guide/logs/fulltext-search.md)。索引配置和
使用详情见[全文索引](/user-guide/manage-data/data-index.md#全文索引)。

### 控制路径自动展开

JSON2 默认最多将 100 个未声明 type hint 的 leaf path 自动存储为结构化列。可以通
过 `max_auto_expanded_paths` 调整这一数量。下面是一个独立的建表示例：

```sql
CREATE TABLE application_logs (
    ts TIMESTAMP TIME INDEX,
    attrs JSON2 (
        max_auto_expanded_paths = 20,
        trace_id STRING
    )
) WITH (
    'append_mode' = 'true'
);
```

将该选项设为 `0` 可以关闭自动展开。声明了 type hint 的路径不占用这一数量。超出限
制的字段仍会保留在特殊的 `remainder` 字段中并可正常查询，因此该选项控制的是存储
布局和性能，而不是 JSON 的逻辑 schema。

### 修改配置

已有 JSON2 列的配置可以通过 `ALTER TABLE ... MODIFY COLUMN` 修改，详见
[修改 JSON2 配置](/reference/sql/alter.md#修改-json2-配置)。

## 查询 JSON2

JSON2 支持通过 `json_get` 函数或点号语法访问嵌套字段。

<AnchorAlias id="json_get-udf" />

### `json_get` 函数

`json_get` 用于按路径读取 JSON2 中的嵌套字段。

`json_get` 的语法如下：

```sql
json_get(json_column, 'path.to.field')
```

返回类型由 GreptimeDB 推断，具体规则见下文[类型推断](#类型推断)。

`json_get` 可以用于 `SELECT`、`WHERE`、`GROUP BY` 等接受表达式的 SQL 子句。例如：

```sql
SELECT
    json_get(attrs, 'trace_id')::STRING AS trace_id,
    json_get(attrs, 'http.status')::BIGINT AS status,
    json_get(attrs, 'latency_ms')::DOUBLE AS latency_ms
FROM application_logs
WHERE json_get(attrs, 'http.status')::BIGINT >= 500;
```

类型明确的提取函数 `json_get_string`、`json_get_int`、`json_get_float` 和
`json_get_bool` 也支持 JSON2 值。详细说明请参考
[JSON 函数](/reference/sql/functions/json.md#提取)。

### 点号语法

可以直接通过点号语法读取 JSON2 中的子路径，并通过从 0 开始的下标访问数组元素：

```sql
json_column.path.to.field
json_column.path[0].field
```

点号语法可以用于 `SELECT`、`WHERE`、`GROUP BY` 等接受表达式的 SQL 子句。例如：

```sql
SELECT
    attrs.trace_id,
    attrs.http.status,
    attrs.latency_ms,
    attrs.items[0].name
FROM application_logs
WHERE attrs.http.status >= 500;
```

路径不存在或数组下标越界时返回 `NULL`。

### 类型推断

使用 `json_get` 或点号语法时，GreptimeDB 按以下规则确定返回类型。

如果访问路径声明了 type hint，则返回该 type hint 指定的类型。例如，`http.status`
声明了 `BIGINT` type hint 时，`json_get(attrs, 'http.status')` 和
`attrs.http.status` 都返回 `BIGINT`。

对于未声明 type hint 的路径，GreptimeDB 会根据查询上下文推断返回类型，包括显式
类型转换（`::TYPE` 或 `CAST(... AS TYPE)`）、函数参数和比较运算等。例如：

```sql
-- 根据显式类型转换的目标类型推断，按 DOUBLE 类型读取字段
SELECT
    json_get(attrs, 'latency_ms')::DOUBLE AS latency_by_function,
    attrs.latency_ms::DOUBLE AS latency_by_dot
FROM application_logs;

-- 根据函数参数要求推断类型
SELECT ABS(attrs.latency_ms) AS latency_ms
FROM application_logs;

-- 根据比较运算要求推断类型
SELECT ts
FROM application_logs
WHERE attrs.http.status >= 500;
```

如果路径已声明 type hint，则先按声明的类型读取；外层显式类型转换作用于读取结果。

如果没有声明 type hint，且查询上下文无法确定返回类型，则默认返回 `STRING`。
例如，在未声明 type hint 的情况下，下面两个表达式都返回 `STRING`，
即使 JSON 中的 `http.status` 存储的是数字：

```sql
SELECT
    json_get(attrs, 'http.status') AS status_by_function,
    attrs.http.status AS status_by_dot
FROM application_logs;
```

<AnchorAlias id="未来规划" />

## 当前限制

JSON2 目前处于 Beta 阶段，存在以下限制：

- JSON2 列不能用作主键。
- JSON root 必须是 object，不支持以 array、string、number、boolean 或 JSON literal `null` 作为 root。
- Type hint 仅支持上文列出的类型，且路径不能穿过 array。
- 结构化展开和 type hint path 最多支持 50 层嵌套。更深且未声明 type hint 的值仍保留在特殊的 `remainder` 字段中并可查询。
