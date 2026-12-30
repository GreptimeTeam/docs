---
title: "GreptimeDB 常见问题"
keywords: [FAQ, 常见问题, 故障排查, 部署, 迁移, 数据模型, 集成]
description: GreptimeDB 常见问题解答，涵盖数据模型、集成、部署运维和版本差异。
---

# 常见问题

:::tip 想了解基础信息？
- GreptimeDB 是什么 / 适用场景 → [为什么选择 GreptimeDB](/user-guide/concepts/why-greptimedb.md)
- 性能基准测试 → [常见技术问题](/user-guide/concepts/features-that-you-concern.md#性能对比其他方案怎么样)
- 指标、日志、链路追踪支持 → [常见技术问题](/user-guide/concepts/features-that-you-concern.md#greptimedb-如何处理-metricslogs-和-traces)
- 高基数处理 → [常见技术问题](/user-guide/concepts/features-that-you-concern.md#如何解决高基数问题)
- 数据模型 → [数据模型](/user-guide/concepts/data-model.md)
:::

## 通用问题

<AnchorAlias id="greptimedb-的设计权衡有哪些" />

### GreptimeDB 适合哪些场景？

GreptimeDB 为持续写入、按时间查询的数据设计：

- 指标、日志、链路追踪和宽事件，用一套系统代替每种信号各一套存储；
- IoT 和边缘设备的遥测数据；
- 数据长期保存在对象存储上，实时监控和历史分析共用一套系统。

有两类操作与 OLTP 数据库不同：

- 更新通过写入完成：写入一行主键和时间戳相同的数据。详见[更新数据](/user-guide/manage-data/overview.md#更新数据)。
- 数据通过 [TTL](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据) 过期，`DELETE` 用于少量数据的修正。

需要多行事务的业务数据可以继续放在 OLTP 数据库中，与 GreptimeDB 并用。

### 哪里可以找到开箱即用的 Demo？

在浏览器中体验，打开[在线 Demo](https://live.cloud.greptime.cn/)。它持续接收指标、日志和链路追踪数据，在内置控制台中即可查询，无需安装或注册。

在本地运行，使用 [demo-scene](https://github.com/GreptimeTeam/demo-scene) 仓库。它提供指标、日志、IoT 等场景的端到端示例，用 Docker Compose 启动。

### GreptimeDB 的性能表现如何？

生产环境中，[OceanBase Cloud](https://greptime.cn/blogs/2025-07-22-user-case-obcloud-log-storage-greptimedb) 以约 1 GB/s 持续写入，保存 300 TB 日志与审计数据，从 Loki 迁移后日志存储成本下降 60%+。[得物](https://greptime.cn/blogs/2025-05-06-poizon-greptimedb-observability)用 Flow 预聚合，将 P99 查询延迟从秒级降到毫秒级。

在公开的对比测试中，GreptimeDB 的写入吞吐是 [TimescaleDB](https://greptime.cn/blogs/2025-12-09-greptimedb-vs-timescaledb-benchmark) 的 2.2 倍，存储占用为 1.1 GB，对方为 20 GB；83 GB 原始日志在 GreptimeDB 中占用 3.03 GB，在 [Loki](https://greptime.cn/blogs/2025-08-07-beyond-loki-greptimedb-log-scenario-performance-report.html) 中占用 6.59 GB。与 InfluxDB、Mimir、ClickHouse、Elasticsearch 和 SQLite 的对比结果见[常见问题](/user-guide/concepts/features-that-you-concern.md#性能对比其他方案怎么样)。

<AnchorAlias id="greptimedb-和-influxdb-有什么区别" />

### GreptimeDB 和其他产品有什么区别？

GreptimeDB 用一个引擎存储指标、日志和链路追踪，用 SQL 和 PromQL 查询，计算与对象存储分离，分布式集群完全开源。

对比页面介绍架构、功能和迁移方式，可以按目前使用的系统查看：

- 指标：[Prometheus](https://greptime.cn/compare/prometheus)、[VictoriaMetrics](https://greptime.cn/compare/victoria-stack)、[InfluxDB](https://greptime.cn/compare/influxdb)
- 日志：[Loki](https://greptime.cn/compare/loki)、[Elasticsearch](https://greptime.cn/compare/elasticsearch)
- 链路追踪：[Grafana Tempo](https://greptime.cn/compare/grafana-tempo)
- 分析型数据库：[ClickHouse](https://greptime.cn/compare/clickhouse)

其他产品见[全部对比](https://greptime.cn/compare/)。迁移方法见[如何从其他数据库迁移到 GreptimeDB？](#如何从其他数据库迁移到-greptimedb)

## 数据模型与 Schema

### Tag 列和 Field 列有什么区别？

- **Tag** 列标识一条时间序列，或把相关的记录归为一组，例如同一个服务的日志。它们组成 `PRIMARY KEY`，并决定数据的排序方式，按靠前的主键列过滤时读取的数据更少。
- **Field** 列存储测量值或属性。

例如在 `system_metrics` 表中，`host` 和 `idc` 是 Tag，`cpu_util` 和 `memory_util` 是 Field，`ts` 是每张表都有的时间索引。两类列都可以添加[索引](/user-guide/manage-data/data-index.md)。详见[数据模型](/user-guide/concepts/data-model.md)和[表设计指南](/user-guide/deployments-administration/performance-tuning/design-table.md)。

### GreptimeDB 支持无 Schema 写入吗？

支持。使用 gRPC Unary 和 Stream 写入、InfluxDB 行协议、OpenTSDB、Prometheus Remote Write、OpenTelemetry、Loki、Splunk HEC 和 Elasticsearch Bulk API 写入时，GreptimeDB 会在首次写入时创建表和列。gRPC Bulk 写入需要先建表。详见[自动生成表结构](/user-guide/ingest-data/overview.md#自动生成表结构)。

### 使用自动建表时，如何指定默认的表选项（TTL、append mode 等）？

可以在三个层级设置：

- **按请求**：在请求中添加 `x-greptime-hints` 头，例如 `x-greptime-hints: ttl=7d, append_mode=true`。写入触发建表时会应用这些选项。详见 [HTTP Hints](/user-guide/protocols/http.md#hints)。
- **按数据库**：数据库中没有单独设置 `ttl` 和 `compaction.*` 的表使用数据库的设置。

  ```sql
  CREATE DATABASE my_db WITH (ttl = '7d');
  ```

  修改这些设置对已有的表同样生效。详见 [CREATE DATABASE](/reference/sql/create.md#create-database)。
- **按表**：建表后可以修改 `ttl`、`append_mode`、`compaction.*` 和 `sst_format`。

  ```sql
  ALTER TABLE my_table SET 'ttl' = '7d';
  ```

`merge_mode` 需要在建表时指定，之后不能修改。建表时设置 `skip_wal='true'` 的表，之后不能再启用 WAL。详见 [ALTER TABLE](/reference/sql/alter.md#修改表的参数)。

### 如何自定义 InfluxDB / Prometheus 协议写入时的默认列名？

通过无 Schema 协议写入时，GreptimeDB 会为自动生成的列加上 `greptime_` 前缀。时间戳列默认命名为 `greptime_timestamp`；OpenTelemetry 日志和链路追踪使用 `timestamp`，gRPC 写入使用客户端指定的列名。值列 `greptime_value` 仅用于单值协议（如 Prometheus Remote Write、OpenTelemetry Metrics），因为每条时间序列只有一个数值。多字段协议（如 InfluxDB Line Protocol）直接使用传入数据的字段名，只有时间戳列会使用默认前缀。

要修改前缀，在 `standalone.toml` 或 `frontend.toml` 中设置 `default_column_prefix`：

```toml
# 去掉 "greptime_" 前缀，列名变为 "value" 和 "timestamp"
default_column_prefix = ""

# 或使用自定义前缀，列名变为 "my_value" 和 "my_timestamp"
# default_column_prefix = "my"
```

`default_column_prefix` 是顶层配置项，修改后需要重启进程。

### 建表后能修改列的数据类型吗？

可以。使用 `ALTER TABLE ... MODIFY COLUMN` 修改 Field 列的数据类型：

```sql
ALTER TABLE monitor MODIFY COLUMN load_15 STRING;
```

目标列必须是 Field 列（不能是 Tag），且必须可为空（nullable），这样类型转换失败时返回 `NULL` 而非报错。

时间索引列是个例外：对于未使用 metric engine 的表，可以将其时间戳单位拓宽为更精细的单位（例如从毫秒拓宽为微秒）：

```sql
ALTER TABLE monitor MODIFY COLUMN ts TIMESTAMP_US;
```

完整的 `ALTER TABLE` 语法参见 [SQL 参考](/reference/sql/alter.md)。

### GreptimeDB 如何处理迟到数据和乱序数据？

GreptimeDB 接受任意时间戳的写入，没有写入时间窗口或顺序要求。迟到和乱序数据正常写入后立即可查。存储引擎的 [Compaction](/user-guide/deployments-administration/manage-data/compaction.md)会在后台自动排序和合并数据。

对于 Append Only 表（常用于日志），行不会被去重，迟到数据只是新增行。对于有主键的表，Tag + Timestamp 组合相同的行遵循[更新语义](/user-guide/manage-data/overview.md#更新数据)。

## 集成与迁移

### GreptimeDB 支持哪些协议、工具和 SDK？

- **写入**：OpenTelemetry (OTLP)、Prometheus Remote Write、InfluxDB 行协议、Loki、Elasticsearch Bulk API、OpenTSDB、Splunk HEC、MySQL、PostgreSQL 和 gRPC。详见[协议](/user-guide/protocols/overview.md)。
- **查询**：[SQL](/user-guide/query-data/sql.md)、[PromQL](/user-guide/query-data/promql.md)，链路追踪还可以使用 [Jaeger 查询接口](/user-guide/query-data/jaeger.md)。
- **工具**：Grafana、Vector、Fluent Bit、Telegraf、Kafka、Metabase、Superset 等。详见[集成](/user-guide/integrations/overview.md)。
- **写入 SDK**：[Go](https://github.com/GreptimeTeam/greptimedb-ingester-go)、[Java](https://github.com/GreptimeTeam/greptimedb-ingester-java)、[Rust](https://github.com/GreptimeTeam/greptimedb-ingester-rust)、[Erlang](https://github.com/GreptimeTeam/greptimedb-ingester-erl)、[.NET](https://github.com/GreptimeTeam/greptimedb-ingester-dotnet) 和 [TypeScript](https://github.com/GreptimeTeam/greptimedb-ingester-ts)。其他语言可以使用 OpenTelemetry SDK、InfluxDB 客户端库，或 MySQL、PostgreSQL 驱动。

### 如何选择合适的写入协议？

根据现有工具和所需吞吐选择。下表是本地测试（100 万时间序列，batch size 1,000）中的相对吞吐：

| 协议 | 相对吞吐 |
| --- | --- |
| gRPC Bulk (Arrow Flight) | 最高（约 37 倍 SQL） |
| gRPC Stream | 约 21 倍 SQL |
| gRPC SDK (Unary) | 约 16 倍 SQL |
| InfluxDB Line Protocol | 约 12 倍 SQL |
| OTLP Logs | 约 8.5 倍 SQL |
| MySQL / PostgreSQL INSERT | 基线 |

**选择建议：**

- **应用代码**：gRPC SDK，支持自动建表。
- **数据迁移和回填**：gRPC Bulk，吞吐最高，需要先建表。
- **IoT 网关、采集器等持续写入**：gRPC Stream，使用长连接。
- **沿用现有采集端**：Telegraf 用 InfluxDB 行协议，OpenTelemetry 用 OTLP。
- **开发调试**：通过 MySQL 或 PostgreSQL 协议执行 `INSERT`。

硬件和测试方法见[写入协议基准测试](https://greptime.cn/blogs/2026-03-24-ingestion-protocol-benchmark)。

### 如何将 Grafana 连接到 GreptimeDB？

按要查看的内容选择数据源，同一个 Grafana 中可以添加多个：

- [GreptimeDB 插件](/user-guide/integrations/grafana.md#greptimedb-数据源插件)：用 SQL 查看指标、日志和 trace。
- [Prometheus 数据源](/user-guide/integrations/grafana.md#prometheus-数据源)：用 PromQL 查看指标，沿用现有仪表盘。
- [Jaeger 数据源](/user-guide/query-data/jaeger.md#配置-jaeger-插件)：搜索和查看 trace。
- [MySQL 数据源](/user-guide/integrations/grafana.md#mysql-数据源)：使用 Grafana 内置的数据源执行 SQL。

### 如何从其他数据库迁移到 GreptimeDB？

按源系统选择迁移指南：[Prometheus](/user-guide/migrate-to-greptimedb/migrate-from-prometheus.md)、[VictoriaMetrics](/user-guide/migrate-to-greptimedb/migrate-from-victoriametrics.md)、[Loki](/user-guide/migrate-to-greptimedb/migrate-from-loki.md)、[InfluxDB](/user-guide/migrate-to-greptimedb/migrate-from-influxdb.md)、[ClickHouse](/user-guide/migrate-to-greptimedb/migrate-from-clickhouse.md)、[MySQL](/user-guide/migrate-to-greptimedb/migrate-from-mysql.md) 或 [PostgreSQL](/user-guide/migrate-to-greptimedb/migrate-from-postgresql.md)。

Prometheus 的查询沿用 PromQL。LogQL 和 Elasticsearch Query DSL 查询需要在切换前改写为 SQL。

## 部署与运维

<AnchorAlias id="数据如何分布" />

### GreptimeDB 的扩展能力如何？

集群通过增加 Datanode 水平扩展。一张表有一个或多个 Region，分区后，这些 Region 可以分布在不同的 Datanode 上，示意图见[对象存储与独立扩展](/user-guide/concepts/why-greptimedb.md#对象存储与独立扩展)。

- **分区**：用 `PARTITION` 子句定义范围分区或[哈希分区](/user-guide/deployments-administration/manage-data/table-sharding.md#哈希分区)（v1.4 及以上版本），之后可以用 [Repartition](/user-guide/deployments-administration/manage-data/repartition.md) 调整规则。Region 内的数据按时间组织。
- **均衡**：用 [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md) 在 Datanode 之间移动 Region。企业版集群可以[自动](/enterprise/autopilot/overview.md)均衡和拆分 Region。
- **存储**：使用 S3、GCS 或 Azure Blob Storage 时，存储容量独立于 Datanode 增长，写缓存和读缓存把近期数据保留在本地。
- **查询**：查询在持有相关 Region 的 Datanode 上并行执行，由 Frontend 合并结果。

### 有哪些部署方式？

- **单机模式**：一个进程包含所有组件，可以运行在 Linux、macOS、Windows、Android ARM64 和 Raspberry Pi 上。详见[安装](/getting-started/installation/overview.md)。
- **集群模式**：Metasrv、Frontend 和 Datanode 作为独立进程运行，可以分别扩容，通常部署在 Kubernetes 上并使用对象存储。高可用部署至少需要 3 个节点。详见[部署与管理](/user-guide/deployments-administration/overview.md)和[容量规划](/user-guide/deployments-administration/capacity-plan.md)。

### Metasrv 的元数据存储后端应该选哪个？

推荐 PostgreSQL 或 MySQL，包括 RDS 等托管服务，元数据可以沿用现有的备份、监控和恢复流程。etcd 同样受支持，适合已经在运维 etcd 的团队。详见[元数据存储配置](/user-guide/deployments-administration/manage-metadata/configuration.md)。

### 使用 etcd 时遇到 `NOSPACE` 错误怎么办？

`NOSPACE` 表示 etcd 的后端数据库已达到空间配额，通常是因为保留了过多历史版本。恢复步骤：

1. 压缩（compact）历史版本。
2. [整理碎片](https://etcd.io/docs/v3.6/op-guide/maintenance/#defragmentation)，回收磁盘空间。
3. 空间占用降到配额以下后，解除告警。

要避免再次出现，启用[基于 revision 的自动压缩](/user-guide/deployments-administration/manage-metadata/manage-etcd.md#安装)，GreptimeDB 不需要这些历史版本。如果当前数据本身接近配额，调高配额，或把元数据迁移到 [MySQL 或 PostgreSQL](/user-guide/deployments-administration/manage-metadata/configuration.md)。

### 如何管理 GreptimeDB？

使用 SQL [管理表](/user-guide/deployments-administration/manage-data/basic-table-operations.md)、[修改 Schema](/reference/sql/alter.md)、设置 [TTL](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据)和添加[索引](/user-guide/manage-data/data-index.md)。节点级设置在[配置文件](/user-guide/deployments-administration/configuration.md)中。

### 如何升级 GreptimeDB？

按照[升级指南](/user-guide/deployments-administration/upgrade.md)操作，其中列出了步骤和各版本的不兼容变更。

### 如何备份和恢复数据？

使用 [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md) 把 schema 和数据导出为快照，保存到本地磁盘或对象存储，再恢复到其他实例，中断的任务可以继续执行。集群还需要[备份元数据](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)。

### 能否在单机模式和集群模式之间迁移数据？

可以。用 [`COPY TO`](/reference/sql/copy.md) 把表导出到 S3 等对象存储，再在目标端用 [`COPY FROM`](/reference/sql/copy.md) 导入。集群只能读写对象存储，[本地文件路径](/user-guide/deployments-administration/migrate-local-sql-file-access.md)仅用于单机模式。迁移整个数据库时使用 [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md)。

### WAL 目录越来越大，正常吗？

正常。WAL 保存尚未 flush 的数据，flush 之后空间会被重新利用。使用本地 WAL 时，目录超过 `purge_threshold`（默认 `1GB`）后开始清理，调低该值可以减小目录，参见[本地 WAL](/user-guide/deployments-administration/wal/local-wal.md)。统计存储用量时查看 `data` 目录。

### 查询报 `Too many files to read concurrently` 怎么处理？

单条查询要扫描的 SST 文件数超过了单查询上限：

```
Too many files to read concurrently: 1528, max allowed: 384
```

常见原因是小 SST 文件过多，例如回填了时间跨度较大的历史数据而 compaction 尚未完成合并，或者上限相对机器的 CPU 和内存偏低。

**诊断**：用 [SSTS_MANIFEST](/reference/sql/information-schema/ssts-manifest.md) 视图看每张表每天的文件数。结果集很大时建议按 `min_ts` 过滤：

```sql
SELECT table_id, date_trunc('day', min_ts), COUNT(*) AS files, SUM(num_rows) AS rows
FROM information_schema.ssts_manifest
WHERE min_ts > '2026-05-01 00:00:00'
GROUP BY table_id, date_trunc('day', min_ts)
ORDER BY files DESC;
```

**处理方式**：

1. 调高 Datanode 或单机实例 `[region_engine.mito]` 下的单查询文件上限：

   ```toml
   [region_engine.mito]
   max_concurrent_scan_files = 1024
   ```

   默认值为 `384`。修改后需要重启对应的 Datanode。

2. 用 SWCS 触发手动 compaction。如果单天的小文件特别多，可以把窗口调到比默认 1 天更小，参见 [Compaction](/user-guide/deployments-administration/manage-data/compaction.md)：

   ```sql
   -- 1 小时窗口，并行度 2
   ADMIN COMPACT_TABLE('<table_name>', 'swcs', 'window=3600,parallelism=2');
   ```

### 如何实现多租户？

为每个租户创建单独的[数据库](/reference/sql/create.md#create-database)，每个数据库有自己的表、schema、TTL 和默认表选项。如果各租户的配置相同，也可以在一个数据库内为每个租户建一张表。租户增多时，集群通过[增加 Datanode](#greptimedb-的扩展能力如何) 扩展。

访问控制有三种方式：

- **应用层**：由服务把每个租户的请求路由到对应的数据库。开源版的[用户权限](/user-guide/deployments-administration/authentication/static.md#权限模式)分为只读、只写和读写，对所有数据库生效，数据库账号由服务持有。
- **独立部署**：每个租户使用一个 GreptimeDB 实例。
- **企业版**：用 [RBAC 和 ACL](/enterprise/user.md) 为每个用户授予指定数据库和表的权限。

### 有哪些灾备方案？

GreptimeDB 支持单机 Remote WAL 加对象存储恢复、集群 Region Failover、跨区域单集群，以及备份与恢复，企业版增加双活互备：两个节点互为备份，适合中小规模或边缘端部署，无需搭建分布式集群。各方案的 RPO 和 RTO 见[灾难恢复概述](/user-guide/deployments-administration/disaster-recovery/overview.md)。

Region Failover 默认关闭，开启方法见 [Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md)。

### 写入报 `Procedure poison key already exists` 怎么处理？

这种错误会阻塞写入。原因是 schema-on-write 触发的 `ALTER TABLE`（比如为新进来的 attribute 自动加列）在重试耗尽后仍然失败（默认重试次数：Metasrv 12 次，单机模式 3 次），元数据存储中留下了未清理的 poison key。后续需要修改同一张表 schema 的写入都会被拒绝。

典型错误形如：

```
Procedure poison key already exists with a different value
Key: /__procedure_poison/table/<table_id>
```

**恢复步骤**：

1. 从元数据存储中删除该 poison key。按你的实际后端和地址替换 `--backend` 与 `--store-addrs`，参见[元数据交互](/reference/command-lines/utilities/metadata-interaction.md#delete-key-value-pair)：

   ```bash
   greptime cli meta del key \
       --store-addrs=$ENDPOINT \
       --backend=postgres-store \
       /__procedure_poison/table/<table_id>
   ```

2. 触发表元数据修复，让 Metasrv 与 Datanode 一致。用受影响的 schema 与表名，参见[表元数据修复](/user-guide/deployments-administration/maintenance/table-reconciliation.md)：

   ```sql
   USE <schema>;
   ADMIN reconcile_table('<table_name>');
   ```

3. 如果写入仍然报 `Column ... not found in logical region`，说明逻辑表的列元数据已经和物理表不一致。用 CLI 工具修复，参见[修复逻辑表](/reference/command-lines/utilities/repair-logical-tables.md)：

   ```bash
   greptime cli meta repair logical-tables \
       --store-addrs=$ENDPOINT \
       --backend=postgres-store \
       --table-names=<table_name> \
       --schema-name=<schema> \
       --catalog-name=greptime
   ```

**排查提示**：如果 `ADMIN reconcile_*` 立刻返回 `Done`，但 Metasrv 日志里完全没有 `Reconciling table:` 这类输出，请求很可能发到了另一个 Metasrv，例如其他 namespace 中的 GreptimeDB。先用 `kubectl get pods -A | grep meta` 确认拓扑，再重试。

### 如何监控和排查问题？

每个组件都提供 Prometheus 兼容的监控指标和健康检查端点。仪表盘配置见[监控](/user-guide/deployments-administration/monitoring/overview.md)，常见问题的处理见[故障排查](/user-guide/deployments-administration/troubleshooting.md)。

<AnchorAlias id="开源版-vs-企业版" />

## 开源版与企业版

<AnchorAlias id="开源版-vs-企业版-vs-云服务" />
<AnchorAlias id="有哪些安全功能" />

### 各版本有什么区别？

开源版是完整的分布式数据库，包含全部写入协议、SQL 和 PromQL、Flow、对象存储和 Region Failover。安全方面提供用户名和密码认证、按用户设置的读写权限，以及 TLS。

企业版增加 RBAC 和库表级 ACL、LDAP 和 SSO、审计日志、读副本、自动 Region 均衡与拆分、双活互备（适合中小规模或边缘端），以及管理控制台，其中的智能体 Greptime Onset（预览）提供智能运维和根因分析。逐项对比见[开源版与企业版对比](/enterprise/overview.md#开源版与企业版对比)。

### GreptimeDB Dashboard 有没有鉴权功能？

启用[认证](/user-guide/deployments-administration/authentication/overview.md)后，开源版 [Dashboard](/getting-started/installation/greptimedb-dashboard.md) 发出的每个查询都要经过数据库的用户校验。需要限制对 Dashboard 页面本身的访问时，在前面部署 Nginx 或 Caddy 等反向代理，配置 HTTP Basic Auth 或接入组织内部的单点登录。

企业版的[管理控制台](/enterprise/console-ui.md)内置登录、SSO 和访问控制。
