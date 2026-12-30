---
keywords: [Prometheus, 长期存储, Remote Write, 数据模型, 配置示例]
description: 介绍如何将 GreptimeDB 作为 Prometheus 的长期存储解决方案，包括配置 Remote Write 和数据模型的映射规则。
---

# Prometheus

GreptimeDB 可以作为 Prometheus 的长期存储解决方案，提供无缝集成体验。

<AnchorAlias id="remote-write-configuration" />

## 配置 Remote Write

### Prometheus 配置文件

要将 GreptimeDB 集成到 Prometheus 中，
请按照以下步骤更新你的 [Prometheus 配置文件](https://prometheus.io/docs/prometheus/latest/configuration/configuration/#configuration-file)（`prometheus.yml`）：

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public
# 如果启用了身份验证，请取消注释并设置鉴权信息
#  basic_auth:
#    username: greptime_user
#    password: greptime_pwd

remote_read:
- url: http://localhost:4000/v1/prometheus/read?db=public
# 如果启用了身份验证，请取消注释并设置鉴权信息
#  basic_auth:
#    username: greptime_user
#    password: greptime_pwd
```

- URL 中的 host 和 port 表示 GreptimeDB 服务器。在此示例中，服务器运行在 `localhost:4000` 上。你可以将其替换为你自己的服务器地址。有关 GreptimeDB 中 HTTP 协议的配置，请参阅 [协议选项](/user-guide/deployments-administration/configuration/protocols.md)。
- URL 中的 `db` 参数表示要写入的数据库。它是可选的。默认情况下，数据库设置为 `public`。
- `basic_auth` 是身份鉴权配置。如果 GreptimeDB 启用了鉴权，请填写用户名和密码。请参阅 [鉴权认证文档](/user-guide/deployments-administration/authentication/overview.md)。

如需为 Remote Write 请求禁用 GreptimeDB 的 WAL，请将 `x-greptime-insert-skip-wal` 请求头设置为 `true`：

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public
  headers:
    x-greptime-insert-skip-wal: "true"
```

该请求头适用于 Remote Write 1.0 和 2.0，包括由 GreptimeDB 合并批次后执行的写入。
禁用 WAL 后，进程重启会导致尚未刷盘的数据丢失。
详情请参阅[为单个写入请求禁用 WAL](/user-guide/protocols/http.md#为单个写入请求禁用-wal)。

### 确认数据已写入

重启 Prometheus 或重新加载配置。收到首批样本后，GreptimeDB 会为每个指标创建一张表。Prometheus 会为每个采集目标写入 `up` 指标，可以在 URL 指定的数据库中查询它：

```sql
SELECT * FROM up ORDER BY greptime_timestamp DESC LIMIT 2;
```

```text varies
+-------------------------+----------------+----------------+------------+
| greptime_timestamp      | greptime_value | instance       | job        |
+-------------------------+----------------+----------------+------------+
| 2026-12-28 04:41:59.710 |              1 | localhost:9090 | prometheus |
| 2026-12-28 04:41:57.706 |              1 | localhost:9090 | prometheus |
+-------------------------+----------------+----------------+------------+
```

如果提示表不存在，在 Prometheus 日志中搜索 `remote`。写入失败的日志包含请求的 URL 和 GreptimeDB 返回的错误。

### Remote Read 标签匹配

从 v1.3.1 开始，Prometheus Remote Read 要求标签列为字符串类型，时间戳列和样本值列除外。存在其他非字符串列时，请求返回错误。

正则表达式匹配整个标签值，例如 `job=~"api"` 只匹配 `api`，不匹配 `api-server`；子串匹配应使用 `job=~".*api.*"`。缺失的标签列和 NULL 标签值按空字符串参与匹配，因此 `label=""` 和 `label=~".*"` 可以匹配缺失或 NULL 的标签，`label!=""` 则会排除它们。

### 原生直方图

GreptimeDB 默认支持通过 Prometheus Remote Write 2.0 写入原生直方图，无需额外的 GreptimeDB 配置。
包含原生直方图的 Remote Write 1.0 请求会被拒绝。

Prometheus 默认使用 Remote Write 1.0。要发送 Prometheus 已采集的原生直方图，
请在 `prometheus.yml` 中选择 Remote Write 2.0 并启用原生直方图发送：

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public
  protobuf_message: io.prometheus.write.v2.Request
  send_native_histograms: true
```

请显式设置 `send_native_histograms: true`，仅选择 v2 消息格式不会启用原生直方图发送。
Prometheus 只有在 global 或 scrape 配置中设置 `scrape_native_histograms: true` 时才会采集原生直方图。
详见 [Prometheus 原生直方图文档](https://prometheus.io/docs/specs/native_histograms/#remote-write--remote-read)。

如果选中的值列是原生直方图，Prometheus Remote Read 会通过 `SAMPLES` 响应返回直方图。请将 `accepted_response_types` 留空或在其中包含 `SAMPLES`。只接受 `STREAMED_XOR_CHUNKS` 的请求会失败。也可以使用 PromQL 查询这些直方图。

Remote Read 选取表中唯一的字段列作为值列。如果有多个字段列，则选取 `greptime_value`。值列必须是 `Float64` 或原生直方图，除值列和时间索引外的其他列都必须是字符串。读取直方图样本时，请查询相应的逻辑表。

Metric Engine 自动创建的 Parquet 物理表现在同时包含浮点值列和原生直方图列。浮点样本和直方图样本请使用不同的指标名，每个逻辑指标只能有一种样本类型。

### 写入 Narthex

要试用实验性的 Narthex 格式，请保持 `prom_store.with_metric_engine = true`，执行 `CREATE DATABASE narthex_demo` 创建独立的数据库。

```yaml
remote_write:
  - url: "http://localhost:4000/v1/prometheus/write?db=narthex_demo&experimental_narthex=true"
```

首次写入时会创建 `sst_format = 'narthex'` 的物理表。如果目标是已有的 Parquet 物理表，请求会失败。查询新库的示例见[原生 PromQL](/user-guide/query-data/promql.md#原生-promql)。

自动创建的 Narthex 表存储浮点样本。首次写入原生直方图时，GreptimeDB 会另建一张物理表存储直方图，表名为原物理表名加后缀 `_metrics_native_histogram`，例如 `greptime_physical_table_metrics_native_histogram`。如果浮点表已经存在，直方图表会沿用它的 compaction 选项和 TTL（`ttl = 'instant'` 除外）。如果先写入的是直方图，则没有浮点表的设置可以沿用。建表后两张表的设置互不影响，请单独设置直方图表的保留时间：

```sql
ALTER TABLE narthex_demo.greptime_physical_table_metrics_native_histogram SET 'ttl' = '30d';
```

如需自定义物理表，请先[选择存储格式](/user-guide/deployments-administration/manage-data/metric-engine.md#选择存储格式)，再提前创建物理表。写入已有的 Narthex 物理表时，在 URL 中指定 `physical_table` 即可，无需设置 `experimental_narthex=true`。

```sql
CREATE TABLE narthex_demo.narthex_metrics (
    greptime_timestamp TIMESTAMP(3) TIME INDEX,
    greptime_value DOUBLE
) ENGINE = metric
WITH (physical_metric_table = '', sst_format = 'narthex');
```

```yaml
remote_write:
  - url: "http://localhost:4000/v1/prometheus/write?db=narthex_demo&physical_table=narthex_metrics"
```

不同版本的 Narthex 格式可能不兼容。你可能需要导出旧版本写入的数据，再重新写入。

### Grafana Alloy 配置文件

如果你使用 Grafana Alloy，请在 Alloy 配置文件（`config.alloy`）中配置 Remote Write。有关更多信息，请参阅 [Alloy 文档](alloy.md#prometheus-remote-write)。

### Vector 配置文件

如果你使用 Vector ，请在 Vector 配置文件（`vector.toml`）中配置 Remote Write。有关更多信息，请参阅 [Vector 文档](vector.md#使用-prometheus-remote-write-协议).

<AnchorAlias id="data-model" />

## 数据模型

在 GreptimeDB 的[数据模型](/user-guide/concepts/data-model.md)中，数据被组织成具有 tag、time index 和 field 的表。
每个 Prometheus 指标写入一张与指标同名的表，可以用 PromQL 或 SQL 查询。

当指标通过远程写入端点写入 GreptimeDB 时，它们将被转换为以下形式：

| Sample Metrics | In GreptimeDB             | GreptimeDB Data Types |
| -------------- | ------------------------- | --------------------- |
| Name           | Table (Auto-created) Name | String                |
| Float value    | Column (Field)            | Double                |
| Native histogram | Column (Field)          | Struct                |
| Timestamp      | Column (Time Index)       | Timestamp             |
| Label          | Column (Tag)              | String                |

例如，以下 Prometheus 指标：

```txt
prometheus_remote_storage_samples_total{instance="localhost:9090", job="prometheus",
remote_name="648f0c", url="http://localhost:4000/v1/prometheus/write"} 500
```

将被转换为表 `prometheus_remote_storage_samples_total` 中的一行：

| Column             | Value                                       | Column  Data  Type |
| :----------------- | :------------------------------------------ | :----------------- |
| instance           | localhost:9090                              | String             |
| job                | prometheus                                  | String             |
| remote_name        | 648f0c                                      | String             |
| url                | `http://localhost:4000/v1/prometheus/write` | String             |
| greptime_value     | 500                                         | Double             |
| greptime_timestamp | The sample's unix timestamp                 | Timestamp          |

## 通过使用 Metric Engine 提高效率

Prometheus Remote Write 默认使用 [Metric Engine](/user-guide/deployments-administration/manage-data/metric-engine.md)。GreptimeDB 为每个指标创建一张逻辑表，并将数据存储在名为 `greptime_physical_table` 的共享物理表中。

如需将新指标写入其他物理表，请在 Remote Write URL 中设置 `physical_table`。如果指定的物理表不存在，GreptimeDB 会自动创建。

```yaml
remote_write:
- url: http://localhost:4000/v1/prometheus/write?db=public&physical_table=prom_metrics
```

首次写入后，使用 `SHOW TABLES` 查看表名，使用指标名查询对应的指标。要查看各指标共用的列，请执行 `DESC TABLE prom_metrics`。

<AnchorAlias id="greptimedb-cluster-with-metric-engine" />

### 在 GreptimeDB 集群上使用 Metric Engine

物理表默认有 16 个哈希分区，同一指标的所有时间序列都写入同一个分区。如需使用其他分区方式，请在写入数据前[选择分区方式](/user-guide/deployments-administration/manage-data/metric-engine.md#为物理表分区)。

例如，如果写入负载在 Kubernetes 各个命名空间之间分布均匀，可以按 `namespace` 标签为 Parquet 物理表分区。如果使用上面的 URL，请在首次写入前创建 `prom_metrics`。

```sql
CREATE TABLE prom_metrics (
    greptime_timestamp TIMESTAMP(3) TIME INDEX,
    greptime_value DOUBLE,
    namespace STRING PRIMARY KEY
)
PARTITION ON COLUMNS (namespace) (
    namespace < 'g',
    namespace >= 'g' AND namespace < 'n',
    namespace >= 'n' AND namespace < 't',
    namespace >= 't'
)
ENGINE = metric
WITH (physical_metric_table = 'true');
```

只需提前定义分区规则中用到的标签。Metric Engine 会自动添加其他标签。

## 特殊标签

通过特殊标签，可以将同一个 Remote Write 请求中的不同指标写入不同的数据库或物理表。以下示例同时使用了两个特殊标签。

| `__name__`         | `x_greptime_database`   | `x_greptime_physical_table`   | `pod_name_label`      | `__normal_label_with_underscore_prefix__`   | `timestamp`               | `value`   |
|--------------------|-------------------------|-------------------------------|-----------------------|---------------------------------------------|---------------------------|-----------|
| `some_metric_name` | `public`                | `p_1`                         | `random_k8s_pod_name` | `true`                                      | `2025-06-17 16:31:52.000` | `12.1`    |

GreptimeDB 将 `x_greptime_database` 和 `x_greptime_physical_table` 识别为写入选项。

### 设置标签

如何将标签设置到指标上，与你所使用的收集指标并发送到数据库的工具（或者代码）相关。

如果你使用 Prometheus 从源获取指标并使用 Remote write 将他们发送到 GreptimeDB 中，可以在全局设定中增加 `external_labels` 的配置。
参考这个[文档](https://prometheus.io/docs/prometheus/latest/configuration/configuration/#configuration-file)。
对于其他的收集工具也是一样的。对于你所使用的工具，你可能需要查找相应的设置。

### `x_greptime_database`

这个选项决定指标数据会被保存到哪个数据库中，该数据库需要被提前创建好（例如通过 `create database xxx` SQL 语句）。

一般来说，同样的技术栈会产生同样名称的指标。
例如你有两个 Kubernetes 集群，但是运行了不同的应用，然后通过一个指标收集工具同时收集两个集群的指标。
这两个集群会产生名称一样但是标签和值完全不同的指标。
如果这些指标被写入到同一个数据库中，那么在使用 Grafana 大盘浏览这些指标的时候，就需要对大盘的每个图表手动设置标签值，才能区分集群进行查看。
这样既繁琐又低效。

在这种情况下，你可以在写入时将指标保存到两个不同的数据库中，然后使用两个大盘分别浏览这些指标。

### `x_greptime_physical_table`

使用此标签为新指标指定物理表。例如，可以将采集频率相同的指标写入同一张物理表。在同一个数据库中，修改此标签不会将已有指标迁移到另一张物理表。

## 在 Remote write 中使用 pipeline

GreptimeDB 支持在 Prometheus Remote Write 协议入口使用 pipeline 处理数据。
你可以通过在 HTTP header 中将 `x-greptime-pipeline-name` 的值设置为需要执行的 pipeline 名称来使用 pipeline 处理流程。

以下是一个非常简单的 pipeline 配置例子，使用 `vrl` 处理器来对每个指标增加一个 `source` 标签：
```YAML
version: 2
processors:
  - vrl:
      source: |
        .source = "local_laptop"
        .

transform:
  - field: greptime_timestamp
    type: time, ms
    index: timestamp
```

结果如下所示
```
mysql> select * from `go_memstats_mcache_inuse_bytes`;
+----------------------------+----------------+--------------------+---------------+--------------+
| greptime_timestamp         | greptime_value | instance           | job           | source       |
+----------------------------+----------------+--------------------+---------------+--------------+
| 2025-07-11 07:42:03.064000 |           1200 | node_exporter:9100 | node-exporter | local_laptop |
| 2025-07-11 07:42:18.069000 |           1200 | node_exporter:9100 | node-exporter | local_laptop |
+----------------------------+----------------+--------------------+---------------+--------------+
2 rows in set (0.01 sec)
```

更多配置详情请参考 [pipeline 相关文档](/reference/pipeline/pipeline-config.md)。

## 性能优化

### 批量写入模式

当 metric engine 启用时，GreptimeDB 支持 Prometheus Remote Write 的批量写入模式，
通过减少单次请求的开销来提高写入吞吐量。
在批量写入模式下，传入的行数据会被累积并以更大的批次刷写到 metric engine 中。

批量写入模式**默认关闭**。
Prometheus Remote Write 通过 metric engine 逻辑表批量处理进行配置。请参阅[服务端写入批量处理](/user-guide/deployments-administration/performance-tuning/write-batching.md#metric-engine-逻辑表批量处理)。

### 请求超时与重试

当 [`http.timeout`](/user-guide/deployments-administration/configuration/protocols.md) 设置为非零值，
且发往 `/v1/prometheus/write` 的 Remote Write 请求处理时间超过该值时，
GreptimeDB 会返回 `504 Gateway Timeout` 而不是 `408 Request Timeout`。
Prometheus 及其他 Remote Write 发送端会对 `5xx` 响应进行重试，
因此超时的请求会被自动重试，而不是被直接丢弃。

有关批量处理的请求确认和 HTTP 超时行为，请参阅[服务端写入批量处理](/user-guide/deployments-administration/performance-tuning/write-batching.md#请求确认和-http-超时)。

### 自定义物理表

如需自定义表选项，请在首次写入前创建物理表。如果 `greptime_physical_table` 已存在，请将以下示例中的表名换成新表名，并在写入新指标时通过 Remote Write URL 中的 `physical_table` 参数指定该表。

<AnchorAlias id="byte-stream-split-encoding-for-float-fields" />

### 浮点字段使用 byte-stream-split 编码

如果大部分数据是浮点样本，可以尝试使用 [byte-stream-split 编码](/reference/sql/create.md#创建使用-byte-stream-split-浮点编码的表)来减少存储空间和读取 I/O。

```sql
CREATE TABLE greptime_physical_table (
    greptime_timestamp TIMESTAMP(3) NOT NULL,
    greptime_value DOUBLE NULL,
    TIME INDEX (greptime_timestamp)
)
ENGINE = metric
WITH (
    "physical_metric_table" = "",
    "experimental_sst_float_field_encoding" = "byte_stream_split"
);
```

这个实验性选项适用于物理表中的所有 `FLOAT` 和 `DOUBLE` 字段列。此选项只能在建表时设置，无法通过 `ALTER TABLE` 或 `x-greptime-hints` 请求头修改。

### 启用跳数索引

如需为写入时自动添加的标签列创建跳数索引，请在[创建物理表](/reference/sql/create.md#创建一个带有跳数索引的物理表)时将 `index.type` 设为 `skipping`。

## VictoriaMetrics Remote Write

VictoriaMetrics 对 Prometheus 远程写入协议进行了轻微修改，以实现更好的压缩效果。
当你使用 `vmagent` 将数据发送到兼容的后端时，该协议会被自动启用。

GreptimeDB 也支持这个变种。将 `vmagent` 的 `-remoteWrite.url` 设为 GreptimeDB 的 Remote Write 地址即可。
例如，如果你在本地安装了 GreptimeDB：

```shell
vmagent -remoteWrite.url=http://localhost:4000/v1/prometheus/write
```

## Metric 表的时间戳精度

Metric 物理表的时间索引支持 `TIMESTAMP(0)`、`TIMESTAMP(3)`、`TIMESTAMP(6)` 和 `TIMESTAMP(9)`，分别表示秒、毫秒、微秒和纳秒。
自动创建的物理表默认使用毫秒精度。要修改新表的默认精度，请设置 [`auto_create_physical_table_timestamp_unit`](/user-guide/deployments-administration/configuration/protocols.md)。如果只需为某张表指定精度，可以在写入前创建物理表，并通过 `physical_table` 指定该表。

```sql
CREATE TABLE metrics_ns (
    greptime_timestamp TIMESTAMP(9) TIME INDEX,
    greptime_value DOUBLE
) ENGINE = metric
WITH (physical_metric_table = '');
```

自动创建的逻辑表继承物理表的时间索引精度。写入时，时间戳转换为目标表的精度；转换到较低精度会截断不足一个单位的部分。
Prometheus 样本的源时间戳精度为毫秒。OTLP 指标的纳秒时间戳可通过预先创建的纳秒精度物理表保存。
