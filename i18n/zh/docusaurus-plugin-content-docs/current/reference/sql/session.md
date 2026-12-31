---
keywords: [SQL 会话, SET 变量, USE 数据库, KILL 查询, 游标, 时区, 查询超时, search_path]
description: 介绍 GreptimeDB 中控制会话的 SQL 语句，包括 SET、USE、KILL 和游标，以及支持的会话变量和示例。
---

# 会话语句

这些语句用于控制当前的 MySQL 或 PostgreSQL 连接，以及服务端正在运行的查询。

## SET

`SET` 用于修改会话变量，修改后的值在连接关闭前有效。

```sql no-run
SET <variable> = <value>
```

例如，设置会话的时区：

```sql
SET time_zone = '+08:00';
```

GreptimeDB 支持以下变量：

| 变量 | 协议 | 描述 |
| --- | --- | --- |
| `time_zone`、`timezone` | MySQL、PostgreSQL | 解析和显示时间戳时使用的时区，例如 `'+08:00'` 或 `'Asia/Shanghai'`。参见 [MySQL](/user-guide/protocols/mysql.md#时区) 和 [PostgreSQL](/user-guide/protocols/postgresql.md#时区) 协议的时区说明。 |
| `max_execution_time` | MySQL | [查询超时](/user-guide/protocols/mysql.md#查询超时)时间，单位为毫秒。 |
| `statement_timeout` | PostgreSQL | [语句执行超时](/user-guide/protocols/postgresql.md#语句执行超时)时间，单位为毫秒，也可以使用带单位的字符串，例如 `'5s'`。 |
| `search_path` | PostgreSQL | 当前数据库。指定多个名称时，使用其中第一个存在的数据库。 |
| `bytea_output` | PostgreSQL | `BINARY` 值的输出格式：`hex` 或 `escape`。 |
| `datestyle` | PostgreSQL | 日期和时间戳的输出格式，例如 `'ISO, DMY'`。 |
| `intervalstyle` | PostgreSQL | 时间间隔的输出格式，例如 `'iso_8601'`。 |
| `read_preference` | MySQL、PostgreSQL | 会话中的查询读取哪类副本。参见[从读副本查询](/enterprise/read-replicas/query-read-replicas.md)。 |
| `skip_wal` | MySQL、PostgreSQL | 会话中的 `INSERT` 是否跳过 WAL：`true` 或 `false`。跳过 WAL 写入且尚未 flush 的数据，在进程重启后会丢失。参见[在当前会话中禁用 WAL](/user-guide/ingest-data/for-iot/sql.md#在当前会话中禁用-wal)。 |
| `query.*` | MySQL、PostgreSQL | 查询选项。参见 [SHOW VARIABLES](./show.md#show-variables)。 |
| `datafusion.explain.show_statistics` | MySQL、PostgreSQL | 是否在 [EXPLAIN](./explain.md#对比预估行数和实际行数) 的物理计划中显示规划器的统计信息。默认为 `false`。 |

设置不支持的变量不会生效，服务端会返回警告。使用 MySQL 协议时，可以在同一连接上执行 `SHOW WARNINGS` 查看。

## USE

`USE` 用于切换会话的当前数据库：

```sql
USE information_schema;
```

`SELECT database()` 返回当前数据库。

## KILL

`KILL` 根据进程 ID 取消正在运行的查询。可以查询 [`INFORMATION_SCHEMA.PROCESS_LIST`](./information-schema/process-list.md) 或执行 [`SHOW PROCESSLIST`](./show.md#show-processlist) 获取 ID：

```sql no-run
KILL '192.168.50.24:4001/5';
```

`KILL QUERY <connection_id>` 取消指定 MySQL 连接上正在运行的查询。`SELECT connection_id()` 返回当前连接的 ID。连接 ID 由各个 Frontend 自行分配，因此要在该连接所在的 Frontend 上执行。通过负载均衡连接时，请使用 `KILL` 加完整的进程 ID，因为同一个数字在另一个 Frontend 上可能对应别的查询。

```sql no-run
KILL QUERY 9;
```

查询被取消后，客户端会收到错误。如果取消发生在返回结果流之前（例如执行 `INSERT ... SELECT` 时），错误为 `Query has been cancelled`；如果发生在读取结果流的过程中，错误为 `Stream has been cancelled`。

## 游标

游标用于分批读取查询结果。游标的所有语句需要在同一连接上执行。

例如，创建一张包含三行数据的表：

```sql
CREATE TABLE cpu_usage (
  host STRING PRIMARY KEY,
  cpu DOUBLE,
  ts TIMESTAMP TIME INDEX
);

INSERT INTO cpu_usage VALUES ('h1', 1, 1000), ('h2', 2, 1000), ('h3', 3, 1000);
```

`DECLARE` 声明游标，每次 `FETCH` 最多返回指定的行数，`CLOSE` 关闭游标：

```sql only=mysql,postgres
DECLARE c CURSOR FOR SELECT host, cpu FROM cpu_usage ORDER BY host;
FETCH 2 FROM c;
FETCH 2 FROM c;
CLOSE c;
```

```text
+------+------+
| host | cpu  |
+------+------+
| h1   |    1 |
| h2   |    2 |
+------+------+
+------+------+
| host | cpu  |
+------+------+
| h3   |    3 |
+------+------+
```

数据读完后，`FETCH` 返回空结果。
