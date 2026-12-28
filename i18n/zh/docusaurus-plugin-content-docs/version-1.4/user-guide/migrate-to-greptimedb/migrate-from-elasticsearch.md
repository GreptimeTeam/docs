---
keywords: [从 Elasticsearch 迁移, Elasticsearch bulk API, Query DSL 转 SQL, Filebeat, Logstash, Vector, 日志迁移, ELK]
description: 介绍如何将 Elasticsearch 中的日志迁移到 GreptimeDB，包括 _bulk 写入、表结构和索引设计、双写、历史数据导入、Query DSL 与 SQL 对照、切换和回滚。
---

# 从 Elasticsearch 迁移

本文介绍如何将日志从 Elasticsearch 迁移到 GreptimeDB。
GreptimeDB 支持 Elasticsearch 的 `_bulk` API，Filebeat、Logstash、Vector 等客户端改一下写入地址和索引名即可继续使用。查询由 Query DSL 改为 SQL。

GreptimeDB 将日志压缩成列存格式，保存在对象存储中。以原始日志存放在块存储上的成本为基准，存储成本最高可降 50 倍，详见[为什么选择 GreptimeDB](/user-guide/concepts/why-greptimedb.md)。

| 在 Elasticsearch 中使用的功能 | 迁移后 | 需要的改动 |
| --- | --- | --- |
| Filebeat、Logstash、Vector、Telegraf 的 `_bulk` 写入 | 直接可用 | 修改地址和索引名，关闭模板和 ILM 设置 |
| 索引和 mapping | 表，首次写入时自动创建 | 在 [Pipeline](/user-guide/logs/manage-pipelines.md) 中定义列类型和索引 |
| Ingest pipeline | GreptimeDB Pipeline | 改写处理器 |
| 按天建索引、用 ILM 删除 | 一张设置了 [TTL](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据) 的表 | 在表或数据库上设置 TTL |
| Query DSL、KQL、Lucene 查询 | SQL | [改写查询](#用-sql-改写-query-dsl) |
| Kibana | [Grafana](/user-guide/integrations/grafana.md) 和 [GreptimeDB Dashboard](/getting-started/installation/greptimedb-dashboard.md) | 重建仪表盘 |
| 告警 | 基于 SQL 查询的 Grafana 告警 | 重建规则 |
| 已有文档 | 用 Logstash 导出，再通过 `_bulk` 写入 | [按时间范围导入](#迁移历史日志) |

## 迁移之前

- [安装 GreptimeDB](/getting-started/installation/overview.md)，准备好 HTTP 地址、数据库名和用户名密码。本文以 `localhost:4000` 和 `public` 数据库为例。示例中的列名用反引号引用，使用 PostgreSQL 协议时改为双引号。
- 列出所有向 Elasticsearch 写入文档的程序，以及查询它的仪表盘、告警和应用。
- 用 `GET /<index>/_mapping` 导出每个索引的 mapping，作为设计表结构的依据。
- 确定要导入多少历史数据。很多日志系统双写满一个保留周期即可切换，不需要导入。

## 设计表结构

不指定 Pipeline 时，GreptimeDB 为每个 JSON 字段创建一列，并以数据到达的时间作为时间索引，适合初步试用。
正式迁移时应定义 Pipeline，用事件时间作为时间索引，并固定每一列的类型。

### 字段与列的对应关系

每类日志用一张表。`app-logs-2026.12.01` 这样按天创建的索引合并为一张表：GreptimeDB 内部按时间组织数据，并按 TTL 清理过期数据。

| Elasticsearch mapping | GreptimeDB 列 |
| --- | --- |
| `@timestamp`（`date`） | `TIMESTAMP` 时间索引 |
| 取值较少且多数查询都会过滤的 `keyword`，如服务名、环境、日志级别 | `STRING` 类型的 Tag |
| 取值很多的 `keyword`，如 trace ID、请求 ID、用户 ID | `STRING` 类型的 Field，加[跳数索引](/user-guide/manage-data/data-index.md#跳数索引) |
| `text` | `STRING` 类型的 Field，加[全文索引](/user-guide/manage-data/data-index.md#全文索引) |
| `integer`、`long` | `INT`、`BIGINT` |
| `float`、`double` | `FLOAT`、`DOUBLE` |
| `boolean` | `BOOLEAN` |

Tag 组成主键，决定数据的排列顺序，选择两三个多数查询都会用到的字段即可。详见[设计表结构](/user-guide/deployments-administration/performance-tuning/design-table.md)。

### 创建 Pipeline

下文以这种格式的应用日志为例：

```json
{"@timestamp": "2026-12-01T00:00:01.500Z", "service": "checkout", "level": "error", "status": 500, "duration_ms": 184.2, "trace_id": "00000000000000a7", "user": "u3", "message": "Connection refused by upstream"}
```

将以下 Pipeline 保存为 `app_logs.yaml`：

```yaml
version: 2
processors:
  - date:
      fields:
        - "@timestamp, ts"
      formats:
        - "%Y-%m-%dT%H:%M:%S%.fZ"
  - select:
      fields:
        - ts
        - service
        - level
        - status
        - duration_ms
        - trace_id
        - user
        - message
transform:
  - field: ts
    type: timestamp, ms
    index: timestamp
  - fields:
      - service
      - level
    type: string
    tag: true
  - field: status
    type: int32
  - field: duration_ms
    type: float64
  - field: trace_id
    type: string
    index: skipping
  - field: user
    type: string
  - field: message
    type: string
    index: fulltext
```

`select` 只保留列出的字段，采集器附加的 `agent`、`host` 等元数据会被丢弃。
如果某个值无法转换成列类型，整个 `_bulk` 请求会被拒绝，返回 `400`。要将这样的值存为 `NULL`，在对应字段上加 `on_failure: ignore`。

如果文档包含嵌套对象（例如采用 Elastic Common Schema），先用 `vrl` 处理器把嵌套的值复制到顶层字段，再在 `select` 和 `transform` 中使用新字段名：

```yaml
processors:
  - vrl:
      source: |
        .service_name = .service.name
        .log_level = .log.level
        .
```

上传 Pipeline：

```bash
curl -X POST "http://localhost:4000/v1/pipelines/app_logs" \
  -F "file=@app_logs.yaml"
```

### 创建表

首次写入时 GreptimeDB 会自动建表。如果要预先设置 TTL 或分区规则，用 Pipeline 生成建表语句：

```bash
curl "http://localhost:4000/v1/pipelines/app_logs/ddl?table=app_logs"
```

在生成的语句中加入所需选项，然后执行：

```sql only=http,mysql
CREATE TABLE IF NOT EXISTS app_logs (
  ts TIMESTAMP(3) NOT NULL,
  `service` STRING NULL,
  `level` STRING NULL,
  `status` INT NULL,
  duration_ms DOUBLE NULL,
  trace_id STRING NULL SKIPPING INDEX WITH (type = 'BLOOM', granularity = '10240', false_positive_rate = '0.01'),
  `user` STRING NULL,
  `message` STRING NULL FULLTEXT INDEX WITH (analyzer = 'English', case_sensitive = 'false', backend = 'bloom'),
  TIME INDEX (ts),
  PRIMARY KEY (`service`, `level`)
) WITH (
  append_mode = 'true',
  ttl = '30d'
);
```

`append_mode = 'true'` 使每个文档单独保存为一行，适合日志。如果应用按 ID 更新文档，建表前先按下一节调整。

### 按 ID 更新文档

GreptimeDB 保存文档正文，不保存 `_bulk` 操作元数据中的 `_id`。要让文档的新版本替换旧版本，需要把 ID 存为一列：

1. 将 Elasticsearch 的文档 ID 写入每个文档的正文，例如字段 `doc_id`。更新时用 `index` 操作发送完整文档，`update` 和 `delete` 操作会被拒绝。
2. 在 Pipeline 的 `select` 列表中加入 `doc_id`，并将它设为 Tag。其他 Tag 只使用不会变化的字段。例如，如果 `level` 可能变化，将 `transform` 中第一个 `fields` 项替换为：

   ```yaml
     - fields:
         - service
         - doc_id
       type: string
       tag: true
     - field: level
       type: string
   ```

3. 用修改后的 Pipeline 重新生成建表语句，去掉 `append_mode` 后建表。主键与 Pipeline 中的 Tag 一致：``PRIMARY KEY (`service`, doc_id)``。
4. 配置[双写](#双写-elasticsearch-和-greptimedb)时，Elasticsearch 输出的 `_id` 也取自这个字段，保证之后导入的 ID 一致：
   - Logstash：加入 `document_id => "%{doc_id}"`。
   - Vector：在 sink 中加入 `id_key: doc_id`，并将 `bulk.action` 设为 `index`。

时间戳和所有主键列都相同时，新行才会替换旧行，因此更新文档时 `@timestamp` 要保持原值。如果主键不包含 ID，Tag 和时间戳相同的不同文档会合并成一行。详见[写入语义](/user-guide/ingest-data/write-semantics.md#去重表)。

## 双写 Elasticsearch 和 GreptimeDB

保留原有的 Elasticsearch 输出，再加一个 GreptimeDB 输出。索引名设为表名 `app_logs`，不带日期后缀。

### Logstash

```
output {
  elasticsearch {
    hosts => ["http://elasticsearch:9200"]
    index => "app-logs"
  }
  elasticsearch {
    hosts => ["http://greptimedb:4000/v1/elasticsearch"]
    index => "app_logs"
    data_stream => false
    manage_template => false
    ilm_enabled => false
    parameters => {
      "pipeline_name" => "app_logs"
    }
    # user => "<username>"
    # password => "<password>"
  }
}
```

### Vector

```yaml
sinks:
  elasticsearch:
    type: elasticsearch
    inputs: [parsed_logs]
    endpoints: ["http://elasticsearch:9200"]
    bulk:
      action: create
      index: app-logs
  greptimedb:
    type: elasticsearch
    inputs: [parsed_logs]
    endpoints: ["http://greptimedb:4000/v1/elasticsearch"]
    api_version: v8
    bulk:
      action: create
      index: app_logs
    query:
      pipeline_name: app_logs
    healthcheck:
      enabled: false
```

Pipeline 从 `@timestamp` 读取事件时间。如果 Vector 事件中的字段名是 `timestamp`，修改 `date` 处理器中的字段名。

### Filebeat

一个 Filebeat 进程只能配置一个输出。要实现双写，可以先把 Filebeat 的事件发送到 Logstash，再使用上面的两个输出；也可以再启动一个 Filebeat 进程，用 `--path.data` 指定单独的数据目录，并使用以下输出：

```yaml
output.elasticsearch:
  hosts: ["http://greptimedb:4000/v1/elasticsearch"]
  index: "app_logs"
  parameters:
    pipeline_name: app_logs

setup.ilm.enabled: false
setup.template.enabled: false
```

采集器的其他配置见 [Elasticsearch](/user-guide/ingest-data/for-observability/elasticsearch.md)。

### 检查写入的数据

```sql only=http,mysql
SELECT ts, `service`, `level`, `message`
FROM app_logs
ORDER BY ts DESC
LIMIT 10;
```

记下开始双写的时间，历史数据导入到这个时间为止。

## 迁移历史日志

Logstash 可以从 Elasticsearch 读出文档，经同一个 Pipeline 写入 GreptimeDB。
每次将一个时间范围导入暂存表，行数一致后再复制到 `app_logs`。这样某个范围导入失败时可以重新导入，`app_logs` 中不会留下重复数据。

1. 创建暂存表：

   ```sql only=http,mysql
   CREATE TABLE app_logs_import LIKE app_logs;
   ```

2. 将以下配置保存为 `import.conf`，并设置时间范围：

   ```
   input {
     elasticsearch {
       hosts => ["http://elasticsearch:9200"]
       index => "app-logs"
       query => '{"query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}}, "sort": ["_doc"]}'
     }
   }
   output {
     elasticsearch {
       hosts => ["http://greptimedb:4000/v1/elasticsearch"]
       index => "app_logs_import"
       data_stream => false
       manage_template => false
       ilm_enabled => false
       parameters => {
         "pipeline_name" => "app_logs"
       }
     }
   }
   ```

   如果要读取多个按天创建的索引，使用 `app-logs-*` 这样的通配符。

3. 运行导入，并指定单独的数据目录，这样可以与负责双写的 Logstash 进程同时运行。Logstash 读完最后一个文档后退出：

   ```bash
   bin/logstash --path.data /tmp/logstash-import -f import.conf
   ```

4. 比对行数：

   ```bash
   curl "http://elasticsearch:9200/app-logs/_count" \
     -H "Content-Type: application/json" \
     -d '{"query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}}}'
   ```

   ```sql only=http,mysql
   SELECT count(*) FROM app_logs_import;
   ```

   如果行数不一致，执行 `TRUNCATE TABLE app_logs_import`，然后重新导入这个范围。

5. 复制数据：

   ```sql only=http,mysql
   INSERT INTO app_logs (ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`)
   SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
   FROM app_logs_import;
   ```

6. `INSERT` 成功后，清空暂存表：

   ```sql only=http,mysql
   TRUNCATE TABLE app_logs_import;
   ```

对每个时间范围重复第 2 到第 6 步。

开始双写的那个时间范围内，`app_logs` 已经有一部分数据。把第 5 步的 `INSERT` 换成下面的语句，只复制缺少的行：

```sql only=http,mysql
INSERT INTO app_logs (ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`)
SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
FROM (
  SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`,
    row_number() OVER (
      PARTITION BY ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
      ORDER BY ts
    ) AS copy_number
  FROM app_logs_import
  EXCEPT
  SELECT ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`,
    row_number() OVER (
      PARTITION BY ts, `service`, `level`, `status`, duration_ms, trace_id, `user`, `message`
      ORDER BY ts
    ) AS copy_number
  FROM app_logs
  WHERE ts >= '2026-12-15T00:00:00Z' AND ts < '2026-12-16T00:00:00Z'
) AS missing_rows;
```

`copy_number` 为内容完全相同的日志编号，因此每一条都会保留。如果第 5 步的 `INSERT` 中断，保留暂存表，等到 [`SHOW PROCESSLIST`](/reference/sql/show.md#show-processlist) 不再列出它，再使用这条语句，并将 `WHERE` 中的时间改为该次导入的范围。

如果表[按 ID 更新文档](#按-id-更新文档)，导入时做以下调整：

- 在 `import.conf` 中将文档 ID 复制到 `doc_id`。用以下内容替换 `input` 部分，`output` 部分不变：

  ```
  input {
    elasticsearch {
      hosts => ["http://elasticsearch:9200"]
      index => "app-logs"
      query => '{"query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}}, "sort": ["_doc"]}'
      docinfo => true
      docinfo_target => "[@metadata][doc]"
    }
  }
  filter {
    mutate {
      replace => { "doc_id" => "%{[@metadata][doc][_id]}" }
    }
  }
  ```

- 在第 5 步的两个列清单中都加入 `doc_id`。所有时间范围都使用这条 `INSERT`，包括开始双写的那个范围。两张表中都有的行只保存一份。
- 后写入的行会替换先写入的行。从第 3 步开始到第 5 步完成，暂停更新该时间范围内的文档，避免导入的旧版本覆盖新版本。

全部导入后，删除暂存表：

```sql only=http,mysql
DROP TABLE app_logs_import;
```

## 用 SQL 改写 Query DSL

SQL 可以通过 [MySQL](/user-guide/protocols/mysql.md)、[PostgreSQL](/user-guide/protocols/postgresql.md) 或 [HTTP](/user-guide/protocols/http.md) 协议执行。日志与链路数据关联这类用 Query DSL 需要在客户端编码完成的操作，也可以直接用 SQL 表达。

### 过滤条件

| Query DSL | SQL 条件 |
| --- | --- |
| `{"term": {"service": "cart"}}` | `` `service` = 'cart' `` |
| `{"terms": {"level": ["warn", "error"]}}` | `` `level` IN ('warn', 'error') `` |
| `{"range": {"status": {"gte": 500}}}` | `` `status` >= 500 `` |
| `{"range": {"@timestamp": {"gte": "now-1h"}}}` | `ts >= now() - '1 hour'::INTERVAL` |
| `{"exists": {"field": "user"}}` | `` `user` IS NOT NULL `` |
| `{"prefix": {"trace_id": "00000000000000a"}}` | `trace_id LIKE '00000000000000a%'` |
| `{"wildcard": {"service": {"value": "c*t"}}}` | `` `service` LIKE 'c%t' `` |
| `{"regexp": {"service": "ca.*\|sea.*"}}` | `` `service` ~ '^(ca.*\|sea.*)$' `` |
| `bool` 的 `must` 或 `filter` | `AND` |
| `bool` 的 `should` | `OR` |
| `bool` 的 `must_not` | `NOT`、`!=`、`NOT IN` |

`` `level` != 'info' `` 这样的否定条件不返回该列为 `NULL` 的行，而 `must_not` 会返回没有该字段的文档。需要包含这些行时，加上 `` OR `level` IS NULL ``。

### 全文搜索

Elasticsearch 在分词时会把文本转成小写。要得到同样不区分大小写的结果，使用 `lower()`；全文索引设置为 `case_sensitive = 'false'` 时，这种写法可以使用索引。

| Query DSL | SQL 条件 |
| --- | --- |
| `{"match": {"message": "connection"}}` | `` matches_term(lower(`message`), 'connection') `` |
| `{"match": {"message": "timeout refused"}}` | `` matches_term(lower(`message`), 'timeout') OR matches_term(lower(`message`), 'refused') `` |
| `{"match": {"message": {"query": "connection timeout", "operator": "and"}}}` | `` matches_term(lower(`message`), 'connection') AND matches_term(lower(`message`), 'timeout') `` |
| `{"match_phrase": {"message": "payment declined"}}` | `` matches_term(lower(`message`), 'payment declined') `` |

搜索日志时通常按时间排序，而不是按评分排序：

```sql only=http,mysql
SELECT ts, `service`, `message`
FROM app_logs
WHERE `level` = 'error'
  AND matches_term(lower(`message`), 'connection')
  AND ts >= now() - '1 hour'::INTERVAL
ORDER BY ts DESC
LIMIT 100;
```

匹配规则见[全文搜索](/user-guide/logs/fulltext-search.md)。

### 聚合

| 聚合 | SQL |
| --- | --- |
| 对 `service` 做 `terms`，`size: 10` | `` SELECT `service`, count(*) AS total FROM app_logs GROUP BY `service` ORDER BY total DESC LIMIT 10 `` |
| `date_histogram`，`fixed_interval: 30m` | `SELECT date_bin('30 minutes'::INTERVAL, ts) AS time_window, count(*) AS total FROM app_logs GROUP BY time_window ORDER BY time_window` |
| `terms` 内嵌 `avg` | `` SELECT `service`, avg(duration_ms) AS avg_duration FROM app_logs GROUP BY `service` `` |
| `stats` | `SELECT count(duration_ms), min(duration_ms), max(duration_ms), avg(duration_ms), sum(duration_ms) FROM app_logs` |
| `percentiles`，取 95 和 99 | `SELECT approx_percentile_cont(duration_ms, 0.95), approx_percentile_cont(duration_ms, 0.99) FROM app_logs` |
| `cardinality` | `SELECT approx_distinct(trace_id) FROM app_logs` |
| `filter` | `` SELECT count(CASE WHEN `status` >= 500 THEN 1 END) FROM app_logs `` |

仪表盘反复执行的聚合，可以用 [Flow](/user-guide/flow-computation/overview.md) 在数据写入时持续计算。

## 比对查询结果

在相同的时间范围内，按小时比对文档数和行数：

```bash
curl "http://elasticsearch:9200/app-logs/_search" \
  -H "Content-Type: application/json" \
  -d '{
    "size": 0,
    "query": {"range": {"@timestamp": {"gte": "2026-12-01T00:00:00Z", "lt": "2026-12-02T00:00:00Z"}}},
    "aggs": {"per_hour": {"date_histogram": {"field": "@timestamp", "fixed_interval": "1h"}}}
  }'
```

```sql only=http,mysql
SELECT date_bin('1 hour'::INTERVAL, ts) AS time_window, count(*) AS total
FROM app_logs
WHERE ts >= '2026-12-01T00:00:00Z' AND ts < '2026-12-02T00:00:00Z'
GROUP BY time_window
ORDER BY time_window;
```

如果某个小时的数量不一致，两边都按 `service` 分组，找出缺少数据的写入方。然后在两个系统上分别执行最重要的搜索和聚合，比对结果。

## 完成切换

1. 将仪表盘、告警和应用切换到 GreptimeDB。
2. 确认整个保留周期内每小时的数量一致，并且 GreptimeDB 的 TTL 与保留策略一致。
3. 从采集器中移除 Elasticsearch 输出。
4. 保留 Elasticsearch 集群，只用于查询，确定不再需要回滚后下线。

## 回滚

在切换的第 3 步之前，Elasticsearch 仍会收到全部数据，把仪表盘、告警和应用指回 Elasticsearch 即可。

第 3 步之后，新产生的日志不再写入 Elasticsearch。回滚时先在采集器中恢复 Elasticsearch 输出，再切换查询。这段时间的日志保留在 GreptimeDB 中，可以继续在 GreptimeDB 中查询。

## 相关文档

- [Elasticsearch 写入](/user-guide/ingest-data/for-observability/elasticsearch.md)
- [管理 Pipeline](/user-guide/logs/manage-pipelines.md)
- [数据索引](/user-guide/manage-data/data-index.md)
- [写入语义](/user-guide/ingest-data/write-semantics.md)
