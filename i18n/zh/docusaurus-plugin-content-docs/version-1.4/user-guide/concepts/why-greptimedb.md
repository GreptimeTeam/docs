---
keywords: [开源可观测性数据库, metrics, logs, traces, 对象存储, 计算存储分离]
description: 说明团队为什么评估 GreptimeDB、GreptimeDB 如何处理 metrics、logs 和 traces，开源版与企业版各自提供的能力，以及如何用自己的数据评估。
---

# 为什么选择 GreptimeDB

团队开始评估新的可观测后端，往往是因为多套信号存储、存储扩容或长期分析的运维成本已经难以忽略。GreptimeDB 用同一个引擎存储和查询指标、日志和链路追踪，数据可以放在本地磁盘或对象存储上。

## GreptimeDB 是什么

GreptimeDB 是开源的可观测性数据库。它用同一个引擎存储和查询指标、日志、链路追踪，并提供统一的 SQL 查询层。GreptimeDB 既可以使用本地存储以单机模式运行，也可以组成以对象存储为持久化存储的分布式集群。

GreptimeDB 的存储、索引、留存和查询路径为持续追加的时间索引数据设计，例如可观测数据和 IoT 数据。需要多行 ACID 事务的业务数据可以继续放在 OLTP 数据库中，与 GreptimeDB 并用；应用通过 MySQL 或 PostgreSQL 协议访问 GreptimeDB。

## 什么是可观测性数据库

可观测性数据库存储和查询遥测数据，包括指标、日志、链路追踪和宽事件，并根据这些数据的语义决定如何存储、建索引、查询和扩展。在 GreptimeDB 中：

- **统一的逻辑模型和查询引擎。** 每种信号都是一张使用 [Tag、Timestamp、Field](./data-model.md) 列的表。SQL 可以查询任意表，PromQL 运行在同一个查询引擎上。
- **保留写入时的语义。** 写入协议声明的语义，例如 OTLP 指标的类型、单位和 temporality，会记录为表选项，并通过[语义层](./semantic-layer.md)对外可见。实验性的[语义图](/user-guide/semantic-layer/semantic-graph.md)根据所查时间窗口内的遥测数据推导实体关系，例如哪些服务之间有调用、某个 Pod 当时运行在哪个节点上。
- **按信号设计物理存储。** Prometheus 和 OTLP 指标写入 Metric Engine，多张逻辑指标表共享一张物理表；OTLP trace 写入按 `trace_id` 分区、带跳数索引的 append-only 表。表选项和写入 hint 可以覆盖这些默认设置。存储格式不影响表结构：同一指标采用 Parquet 或实验性的 [Narthex 格式](/user-guide/ingest-data/for-observability/prometheus.md#写入-narthex)存储时，列完全相同，同样的 SQL 查询对两种格式都适用。

关于这个概念的由来，以及它与可观测性平台、通用分析型数据库的区别，参见博客文章 [Observability Database：数据库该理解遥测数据吗？](https://greptime.cn/blogs/2026-08-26-what-is-an-observability-database)。

<AnchorAlias id="问题三种信号三套系统" />
<AnchorAlias id="统一处理可观测数据" />

## 为什么用一个引擎处理三种信号

指标、日志和链路追踪分散在不同数据库时，每套系统都有自己的容量模型、生命周期策略、查询方式和故障边界。故障排查要么搬运数据，要么在几套系统之间来回查询。

GreptimeDB 用同一个引擎处理三类信号，并采用共同的 [Tag、Timestamp、Field 列语义](./data-model.md)：

- 指标、日志、链路追踪共用一套存储和生命周期管理机制；
- 所有信号都可以使用 SQL 查询，指标还可以使用 PromQL；
- [Flow](/user-guide/flow-computation/overview.md)用于持续聚合，并把派生结果物化到 sink table；
- instrumentation 记录了共同标识时，可以通过 SQL 关联不同信号。

三种信号共用引擎、存储和查询层，每种信号仍使用自己的表和 schema，也可以按需采用[宽事件模型](./observability-2.md)。

<AnchorAlias id="一个列式引擎不同的表" />

## 一个引擎，不同的表

指标点、日志、span 和宽事件的访问方式和留存要求不同，每类负载使用适合自己的表：

- 指标通常用主键列保存 labels，并使用 PromQL 查询；
- 日志常用 append-only 表，并根据查询方式选择全文索引或倒排索引；
- 链路追踪保留 trace 和 span 标识，可以使用 SQL 或 Jaeger 兼容接口查询；
- 宽事件为事后分析保留更多上下文。

这些表可以分别配置 schema、索引、TTL、compaction 选项和存储后端。具体机制参见[数据模型](./data-model.md)和[存储位置](./storage-location.md)。

## 实时监控与历史分析，共用一套系统

故障处置需要快速查询近期数据，趋势分析、容量评估和事后排查则可能扫描几周甚至几个月的数据。如果分别使用监控后端和分析数据库，就要多维护一条写入链路、一份数据副本和一套系统。

在使用对象存储的分布式部署中，GreptimeDB 用同一个引擎、同一套存储与查询基础处理这两类负载。近期数据可以通过内存和本地缓存加速，持久化数据则保存在对象存储中，供更长时间范围的查询使用。长期分析不需要另建分析数据库和数据复制链路。

![在使用对象存储的分布式部署中，实时监控与历史分析的负载特征不同，但共用 GreptimeDB 的引擎、存储系统和查询层。](/shared-system-realtime-historical.zh.svg)

<AnchorAlias id="对象存储成本低一个数量级" />
<AnchorAlias id="基于-kubernetes-的弹性扩展" />

## 对象存储与独立扩展

持久化文件绑定在计算节点上时，增加容量往往伴随数据迁移、本地磁盘再均衡，或者存储与计算一起扩容。留存数据越多，集群调整越重。

分布式 GreptimeDB 使用共享对象存储时，持久化数据文件可以放在 Amazon S3、Google Cloud Storage、Azure Blob Storage 等服务中。Datanode 负责写入、compaction 和查询，本地磁盘可以缓存远端数据。计算容量与对象存储容量可以分别调整，不必在 Datanode 之间复制全部持久化文件。具体参见[架构](./architecture.md)和[存储位置](./storage-location.md)。

### 存储成本如何计算

以原始数据不压缩、存放在 EBS 等块存储上的成本为基准，GreptimeDB 使用对象存储时，存储成本最高可降 50 倍：

| 因素 | 依据 | 降幅 |
| --- | --- | --- |
| 对象存储单价 | S3 Standard 每 GB 每月 0.023 美元；EBS SSD 卷为 0.08 美元（gp3）到 0.125 美元（io2），并按预置容量计费 | 最高 5 倍 |
| 数据压缩 | 日志和指标按列压缩存储，约为原始大小的 1/10 | 约 10 倍 |
| 合计 | 5 × 10 | 最高 50 倍 |

单价为 2026 年 12 月 AWS 美国东部（弗吉尼亚北部）区域的 [S3](https://aws.amazon.com/s3/pricing/) 和 [EBS](https://aws.amazon.com/ebs/pricing/) 公开价格。计算范围是数据存储费用，不含计算、缓存盘和对象存储请求；代入所在区域和卷类型的单价，以及[自己数据的压缩率](#用自己的数据评估)，可以算出自己的降幅。

<AnchorAlias id="易于集成" />
<AnchorAlias id="灵活部署从边缘到云" />

<AnchorAlias id="协议和查询边界" />

## 协议与查询

迁移成本常常不在数据库部署本身，而在采集端、仪表盘和客户端代码。GreptimeDB 支持通过多种现有协议写入数据：

- Prometheus Remote Write 写入指标；
- OpenTelemetry OTLP/HTTP 写入指标、日志和链路追踪；
- Loki Push API 写入日志；
- Elasticsearch Bulk API 写入文档；
- InfluxDB Line Protocol、MySQL、PostgreSQL，以及 GreptimeDB 的 gRPC 和 HTTP API。

现有采集端修改写入地址即可接入，部分协议还需要添加请求头。写入后，所有信号都可以用 [SQL](/user-guide/query-data/sql.md) 查询，指标沿用 [PromQL](/user-guide/query-data/promql.md)，链路追踪沿用 [Jaeger 兼容查询接口](/user-guide/query-data/jaeger.md)。

日志使用 SQL 查询。用 LogQL 和 Elasticsearch Query DSL 编写的查询，以及依赖它们的仪表盘和告警，需要在切换前改写。各系统的改动范围见[迁移指南](/user-guide/migrate-to-greptimedb/overview.md)。

<AnchorAlias id="开源版与-enterprise-的边界" />

## 开源版与企业版

开源版包括单机和集群部署、对象存储、SQL、PromQL、Flow、索引、Region Failover、备份恢复，以及上面列出的写入接口。

GreptimeDB 企业版增加读副本、通过 Datanode group 隔离负载、自动 Region 均衡与重分区、RBAC、LDAP 和 SSO、审计日志，以及双活互备。两个版本的逐项对比见[企业版概述](/enterprise/overview.md#开源版与企业版对比)。

## 可以按需调整的配置

指标、日志和链路追踪共用一套系统，每类负载可以单独调优：

- [表设计](/user-guide/deployments-administration/performance-tuning/design-table.md)：选择 schema、主键、索引、append-only 模式和分区方式；通过 [TTL](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据)控制留存周期，并按负载调整 [compaction](/user-guide/deployments-administration/manage-data/compaction.md)。
- [容量规划](/user-guide/deployments-administration/capacity-plan.md)：根据写入量以及近期查询与历史查询的比例，规划计算资源、内存和本地缓存；再结合[性能调优指南](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md)中的运行指标调整缓存和查询配置。
- [持久性与恢复](/user-guide/deployments-administration/disaster-recovery/overview.md)：根据 RPO 和 RTO 选择 [WAL 模式](/user-guide/deployments-administration/wal/overview.md)、元数据存储、对象存储策略以及备份恢复流程。
- [Region 运维](/user-guide/deployments-administration/manage-data/overview.md)：为分布式部署规划分片、手动 Region 迁移和 failover。企业版还可以使用 [Datanode group](/enterprise/deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md)隔离负载，并通过 [Region Balancer](/enterprise/autopilot/region-balancer.md)自动均衡 Region。

<AnchorAlias id="高性能" />

## 生产用户公开的数据

- [OceanBase Cloud](https://greptime.cn/blogs/2025-07-22-user-case-obcloud-log-storage-greptimedb) 运行着 80+ 套 GreptimeDB 企业版集群，最大的单集群保存 50 TB 数据。这些集群共保存 300 TB 日志与 SQL 审计数据，留存周期为 7 天，持续写入吞吐约 1 GB/s。从 Loki 迁移后，整体日志存储成本下降 60%+。
- [得物](https://greptime.cn/blogs/2025-05-06-poizon-greptimedb-observability)使用 Flow 从明细事件持续维护 10 秒、1 分钟和 10 分钟粒度的聚合结果。预聚合将 P99 查询延迟从秒级降到毫秒级。

对比测试的结果和条件见[常见问题](./features-that-you-concern.md#性能对比其他方案怎么样)。规划容量时，[用自己的数据测一轮](#用自己的数据评估)。

## 用 agent 排查故障的实测结果

[Agent RCA Bench](https://rca-bench.greptime.com/#zh) 完成了 504 次端到端排查——6 个模型、14 个故障、每组重复两次——覆盖三种接口：Prometheus、Loki、Tempo 各自的原生查询 API；GreptimeDB 表之上的只读 SQL 与 PromQL；以及在此基础上再加一层[语义层](./semantic-layer.md)。

与三个独立后端相比，GreptimeDB 接口的结果是：

- **错误诊断少 40%**——168 次排查中错 38 次，三个后端错 63 次；正确根因 130 次对 105 次。
- **读取的输入 token 少 48%**——1.998 亿对 3.818 亿。6 个模型读取的 token 都更少，其中 5 个准确率也更高。
- **整体成本低约 45%**——全部排查的估算费用 98–101 美元，三个后端为 184–187 美元。按正确诊断次数平均，每次为 0.76–0.77 美元，三个后端为 1.75–1.78 美元，降低约 57%。

[完整报告](https://github.com/GreptimeTeam/agent-rca-bench/blob/main/REPORT.md)公开了测量协议、逐次运行数据和每项结论的适用范围。

<AnchorAlias id="greptimedb-对比" />

## 和现有方案比较

实际选型通常是在现有可观测系统之间比较：指标侧的 Prometheus、Mimir、Thanos，日志与链路侧的 Loki、Tempo、Elasticsearch，以及 VictoriaMetrics、ClickHouse 或 ClickStack。

[GreptimeDB 对比页面](https://greptime.cn/compare/)按产品列出了架构、协议与查询差异、迁移路径和基准测试条件。从当前正在使用的系统进入对应页面。

## 用自己的数据评估

准备一份已知原始大小的日志样本，写入后比较原始大小和落盘大小，再运行团队常用的查询。以下步骤适用于按[快速开始](/getting-started/quick-start.md)启动的单机实例。

1. 导出一份有代表性的样本，保存为 `sample.ndjson`，每行一个 JSON 对象。下面的命令假定字段为 `ts`（毫秒级 Unix 时间戳）、`service`、`level`、`message` 和 `duration_ms`，请按实际数据修改字段名。记录行数和字节数：

   ```shell
   wc -l -c sample.ndjson
   ```

2. 写入数据。内置的 `greptime_identity` Pipeline 会根据 JSON 字段自动创建一张 append-only 表：

   ```shell
   curl -X POST \
     "http://localhost:4000/v1/ingest?db=public&table=eval_logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms" \
     -H "Content-Type: application/x-ndjson" \
     --data-binary @sample.ndjson
   ```

   HTTP 请求体默认上限为 64 MB，样本更大时拆成多个文件依次写入。

3. 用 MySQL 客户端执行 flush，再查询表的大小：

   ```sql
   ADMIN flush_table('eval_logs');

   SELECT
     sum(r.region_rows) AS row_count,
     sum(r.sst_size) AS sst_bytes,
     sum(r.index_size) AS index_bytes
   FROM information_schema.region_statistics r
   JOIN information_schema.tables t ON r.table_id = t.table_id
   WHERE t.table_schema = 'public' AND t.table_name = 'eval_logs';
   ```

   `row_count` 应与第 1 步的行数一致。用原始字节数除以 `sst_bytes`，得到相对 NDJSON 的压缩率。要和现有系统比较，使用同一批数据在现有系统中的磁盘占用。

   自动创建的表没有索引，因此这里的 `index_bytes` 为 `0`。要把索引计算在内，先按生产环境的[索引](/user-guide/manage-data/data-index.md)建表再写入，并把 `sst_bytes` 和 `index_bytes` 相加。

4. 运行三类典型查询：某个服务的最近日志、关键词计数、按时间窗口聚合。

   ```sql
   SELECT ts, `level`, `message`
   FROM eval_logs
   WHERE service = 'checkout'
   ORDER BY ts DESC
   LIMIT 100;

   SELECT count(*)
   FROM eval_logs
   WHERE matches_term(`message`, 'timeout');

   SELECT
     date_bin('10 minutes'::INTERVAL, ts) AS time_window,
     service,
     count(*) AS row_count,
     approx_percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms
   FROM eval_logs
   GROUP BY time_window, service
   ORDER BY time_window, service;
   ```

   后续执行可能命中缓存，每条查询应多运行几次。在查询前加 `EXPLAIN ANALYZE` 可以查看各算子的耗时。

5. 删除样本表：

   ```sql
   DROP TABLE eval_logs;
   ```

评估指标场景时，可以把 GreptimeDB 加为 [Prometheus remote write](/user-guide/ingest-data/for-observability/prometheus.md) 的第二个写入目标，在两套系统上运行相同的 PromQL 对比结果。集群规模的估算方法见[容量规划](/user-guide/deployments-administration/capacity-plan.md)。

## 下一步

- 通过[快速开始](/getting-started/quick-start.md)在本地验证写入和查询。
- 对照[产品比较](https://greptime.cn/compare/)检查当前技术栈的差异。
- 生产切换前，通过[迁移指南](/user-guide/migrate-to-greptimedb/overview.md)确认协议、查询、仪表盘和历史数据的改动范围。
