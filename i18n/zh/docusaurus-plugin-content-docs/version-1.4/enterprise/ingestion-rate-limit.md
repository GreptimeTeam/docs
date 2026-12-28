---
keywords: [写入限流, 写入速率限制, 数据库选项, 每秒行数, GreptimeDB 企业版]
description: 介绍如何在 GreptimeDB 企业版的单机和分布式部署中配置数据库级写入限流。
---

# 写入限流

GreptimeDB 企业版支持按数据库限制每秒写入的行数。同一数据库中的所有表共享
限流额度，每个数据库可以独立配置。该功能适用于单机和分布式部署。

<AnchorAlias id="限流机制" />
<AnchorAlias id="突发写入和大批次" />
<AnchorAlias id="单机和分布式部署" />

## 限流规则

配置的速率是整个部署中该数据库所有客户端写入的目标速率，并非每个一秒窗口内的
严格上限。

- **计入限流的写入**：客户端写入的每一行，包括写入协议转换后生成的行。写入
  后续失败时也会计入。Flow 生成的写入不计入。
- **大批次**：超过限流速率的批次仍可能被接受，之后的写入会被拒绝，直到平均
  速率回到限流值以内。例如，单机部署的限流值为每秒 1,000 行时，写入一个
  3,000 行的批次后，后续写入可能在约两秒内被拒绝。关闭后重新开启限流不会
  缩短这段时间。
- **集群**：各 Frontend 按负载共享限流额度，总写入速率可能短时间超过配置值。
  限流值应大于 Frontend 数量，否则总写入速率可能持续高于配置值。

## 配置限流

将数据库选项 `ingest_rows_rate_limit` 设置为正整数，以指定目标写入速率，单位为
行/秒。该值必须在无符号 64 位整数范围内，不接受 `1000/s` 等带单位的值。
默认不设置此选项，写入速率不受限制。

通过 [`CREATE DATABASE`](/reference/sql/create.md#create-database) 创建数据库，
将目标写入速率设置为每秒 10,000 行：

```sql
CREATE DATABASE logs WITH ('ingest_rows_rate_limit' = '10000');
```

通过 [`ALTER DATABASE`](/reference/sql/alter.md#alter-database) 修改已有数据库的
写入速率：

```sql
ALTER DATABASE logs SET 'ingest_rows_rate_limit' = '20000';
```

修改后无需重启服务。在集群中，修改可能需要一小段时间才会在所有 Frontend 上生效。

该选项作用于整个数据库，不能在单个表上设置。创建新表时，它不会作为表选项
被继承。

通过 [`SHOW CREATE DATABASE`](/reference/sql/show.md#show-create-database)
查看已配置的值：

```sql
SHOW CREATE DATABASE logs;
```

## 关闭限流

移除该选项即可恢复不限速的写入：

```sql
ALTER DATABASE logs UNSET 'ingest_rows_rate_limit';
```

将值设置为 `0` 也可以关闭限流：

```sql
ALTER DATABASE logs SET 'ingest_rows_rate_limit' = '0';
```

## 处理被拒绝的写入

额度不足时，写入会返回可重试的 `RateLimited` 错误，GreptimeDB 状态码为
`6001`。HTTP 写入请求返回 `429 Too Many Requests`，原生 gRPC 请求返回
`RESOURCE_EXHAUSTED`。错误信息包含数据库名、被拒绝的行数、当前额度和
数据库配置的限流值。

重试时应使用带随机抖动的指数退避，为额度补充留出时间。减小批次可以缩短
大批量写入之后写入被拒绝的时间。避免立即连续重试。
