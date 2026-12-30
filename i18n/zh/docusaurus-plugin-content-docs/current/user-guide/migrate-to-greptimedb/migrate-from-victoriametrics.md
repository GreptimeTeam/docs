---
keywords: [从 VictoriaMetrics 迁移, vmagent, vmalert, Remote Write, MetricsQL, PromQL, Grafana, 指标迁移, 历史数据导入]
description: 介绍如何将指标从 VictoriaMetrics 迁移到 GreptimeDB，包括用 vmagent 双写、导入历史数据、比对查询结果，以及切换 Grafana 仪表盘和 vmalert 规则。
---

# 从 VictoriaMetrics 迁移

GreptimeDB 支持 Prometheus Remote Write，也支持 `vmagent` 使用的 VictoriaMetrics Remote Write 协议，并通过 Prometheus HTTP API 提供 PromQL 查询。`vmagent`、`vmalert`、抓取配置和 exporter 都可以继续使用。
迁移后，指标可以存放在对象存储中；同一份数据还可以用 SQL 查询，并与日志、链路数据关联。

| 正在使用的功能 | 迁移后 | 需要的改动 |
| --- | --- | --- |
| `vmagent`、抓取配置、exporter | 保持不变 | 在 `-remoteWrite.url` 中加入 GreptimeDB 的地址 |
| 使用 Remote Write 的 Prometheus | 保持不变 | 在 `remote_write` 中加入 GreptimeDB 的地址 |
| 向 VictoriaMetrics 发送 InfluxDB、Graphite 或 OpenTSDB 数据的客户端 | 协议不变 | 改为发送到 `vmagent`，由它通过 Remote Write 转发 |
| PromQL 查询 | 通过 Prometheus HTTP API 执行 | 选择器以指标名开头；对照[已知差异](/user-guide/query-data/promql.md#v130-已知差异)检查查询 |
| MetricsQL 扩展语法 | 改写为 PromQL | 见[改写 MetricsQL 查询](#改写-metricsql-查询) |
| Grafana 仪表盘 | 使用 Prometheus 类型的数据源 | 更换数据源；标签变量写成 `label_values(<metric>, <label>)` |
| `vmalert` 规则和 Alertmanager | 使用 PromQL 的规则不变 | 修改 `vmalert` 的数据源地址和 Remote Write 地址 |
| 集群版的租户 | 每个租户对应一个数据库 | 写入之前先创建数据库 |
| 历史数据 | 通过导出接口复制 | 运行[导入程序](#迁移历史数据) |

迁移分四步：双写、复制历史数据、比对查询结果、把查询切换到 GreptimeDB。最后一步之前，查询和告警仍由 VictoriaMetrics 提供。

## 迁移之前

- [安装 GreptimeDB](/getting-started/installation/overview.md)，准备好 HTTP 地址、数据库名和用户名密码。本文中 GreptimeDB 的地址为 `localhost:4000`，数据库为 `public`；VictoriaMetrics 的地址为 `localhost:8428`。
- 先设置保留时长，再导入历史数据。如果 [TTL](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据) 短于历史数据的时间跨度，超出部分导入后会过期。可以参照 VictoriaMetrics 的 `-retentionPeriod` 设置。
- 列出所有使用 VictoriaMetrics 的写入端、仪表盘、记录规则、告警规则和脚本。
- 检查指标名和标签名。VictoriaMetrics 接受 `host.name` 这样的名称，而 GreptimeDB 的标签名只能包含字母、数字和下划线。如果有其他字符，写入 GreptimeDB 之前先[替换名称中的字符](#替换不支持的字符)。

### 指标的存储方式

每个指标对应一张表：标签存为 Tag 列，样本时间戳存为时间索引，样本值存为 `greptime_value` 列。
GreptimeDB 面向无限基数设计，并在 10 亿基数下完成了测试，迁移前不需要删减标签或预先聚合。
完整的对应关系见[数据模型](/user-guide/ingest-data/for-observability/prometheus.md#data-model)。

### 接口地址

| 用途 | VictoriaMetrics 单机版 | VictoriaMetrics 集群版 | GreptimeDB |
| --- | --- | --- | --- |
| Remote Write | `http://<victoriametrics>:8428/api/v1/write` | `http://<vminsert>:8480/insert/<accountID>/prometheus/api/v1/write` | `http://<greptimedb>:4000/v1/prometheus/write?db=<db>` |
| Prometheus HTTP API | `http://<victoriametrics>:8428` | `http://<vmselect>:8481/select/<accountID>/prometheus` | `http://<greptimedb>:4000/v1/prometheus` |
| 导出 | `http://<victoriametrics>:8428/api/v1/export` | `http://<vmselect>:8481/select/<accountID>/prometheus/api/v1/export` | — |

## 双写 VictoriaMetrics 和 GreptimeDB

### vmagent

把 GreptimeDB 添加为第二个 `-remoteWrite.url`。`vmagent` 会向每个地址发送全部数据，并为每个地址维护独立的队列：

```shell
vmagent \
  -promscrape.config=/etc/vmagent/scrape.yml \
  -remoteWrite.url='http://localhost:8428/api/v1/write' \
  -remoteWrite.url='http://localhost:4000/v1/prometheus/write?db=public'
```

- **鉴权：** `-remoteWrite.basicAuth.username` 和 `-remoteWrite.basicAuth.password` 按位置与 `-remoteWrite.url` 对应。如果只有 GreptimeDB 开启了鉴权，先传一个空值：`-remoteWrite.basicAuth.username='' -remoteWrite.basicAuth.username='<username>'`。
- **分片：** 启用 `-remoteWrite.shardByURL` 后，`vmagent` 会把序列分散到各个地址。这种情况下，另外运行一个只写入 GreptimeDB 的 `vmagent`。
- **直接写入 VictoriaMetrics 的客户端：** 改为写入 `vmagent`。它支持同样的写入协议。InfluxDB 行协议等基于 HTTP 的协议默认使用 `8429` 端口；Graphite 和 OpenTSDB 需要设置 `-graphiteListenAddr` 或 `-opentsdbListenAddr`，客户端写入对应的地址。

### 替换不支持的字符

如果 Remote Write 请求中有不支持的标签名，GreptimeDB 会拒绝整个请求，`vmagent` 随后丢弃这批数据，其中的其他序列也不会写入。存在这类名称时，只在发送给 GreptimeDB 的数据中把这些字符替换为下划线。将以下规则保存为 `greptimedb-relabel.yml`：

```yaml
- action: labelmap_all
  regex: '[^a-zA-Z0-9_]'
  replacement: '_'
- action: replace_all
  source_labels: [__name__]
  target_label: __name__
  regex: '[^a-zA-Z0-9_:]'
  replacement: '_'
```

然后为第二个地址指定这个文件，第一个地址传空值：

```shell
  -remoteWrite.urlRelabelConfig='' \
  -remoteWrite.urlRelabelConfig=greptimedb-relabel.yml
```

例如，`node.load{host.name="a"}` 会存为 `node_load{host_name="a"}`。导入历史数据的程序使用同样的替换规则。

替换后不能出现重名。例如，`node.load` 和 `node_load` 会写入同一张表，标签和时间戳都相同的样本会互相覆盖。以下命令列出替换后重复的名称，`START` 设为需要保留的最早时间：

```bash
set -o pipefail
START=2026-12-01T00:00:00Z

# Metric names
curl -fsS "http://localhost:8428/api/v1/label/__name__/values?start=$START" |
  jq -r '.data[]' | sed 's/[^a-zA-Z0-9_:]/_/g' | sort | uniq -d

# Label names
curl -fsS "http://localhost:8428/api/v1/labels?start=$START" |
  jq -r '.data[]' | sed 's/[^a-zA-Z0-9_]/_/g' | sort | uniq -d
```

两条命令都没有报错，结果才有效。VictoriaMetrics 返回的名称数量有上限，指标名由 `-search.maxTagValues` 设置，标签名由 `-search.maxTagKeys` 设置。如果名称数量超过上限，先调高再检查。

如果有输出，为其中一个原始名称指定新的名称。例如，在 `greptimedb-relabel.yml` 的其他规则之前加入：

```yaml
- action: replace
  source_labels: [__name__]
  regex: 'node\.load'
  target_label: __name__
  replacement: node_load_legacy
```

[导入历史数据](#导入-greptimedb)时使用同样的名称：

```bash
gunzip -c vm-2026-12-01.jsonl.gz |
  sed 's/"__name__":"node\.load"/"__name__":"node_load_legacy"/' |
  ./vm2greptime -url 'http://localhost:4000/v1/prometheus/write?db=public'
```

### Prometheus

如果 Prometheus 直接写入 VictoriaMetrics，在 `prometheus.yml` 中加入 GreptimeDB：

```yaml
remote_write:
  - url: http://localhost:8428/api/v1/write
  - url: http://localhost:4000/v1/prometheus/write?db=public
    # 如果开启了鉴权，设置用户名和密码。
    # basic_auth:
    #   username: <username>
    #   password: <password>
```

### 检查新数据

记下最后一个写入端开始向 GreptimeDB 发送数据的时间，导入历史数据时要覆盖到这个时间点。

确认数据已经写入：

```bash
curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=count(up)"
```

如果缺少某个指标，在 `vmagent` 日志中搜索 `was rejected`，日志中有 GreptimeDB 返回的原因。

## 迁移历史数据

### 从 VictoriaMetrics 导出

[导出接口](https://docs.victoriametrics.com/victoriametrics/single-server-victoriametrics/#how-to-export-data-in-json-line-format)以 JSON Lines 格式返回原始样本。以下命令将一天内的全部序列导出为一个压缩文件：

```bash
curl --fail -H 'Accept-Encoding: gzip' http://localhost:8428/api/v1/export \
  -d 'match[]={__name__!=""}' \
  -d 'start=2026-12-01T00:00:00Z' \
  -d 'end=2026-12-02T00:00:00Z' \
  -d 'max_rows_per_line=10000' \
  -o vm-2026-12-01.jsonl.gz
```

对需要保留的每一天重复执行。最后一段的结束时间设为前面记录的时间之后几分钟，让导出的数据与新数据有所重叠。

- `max_rows_per_line` 把较长的序列拆成多行，限制导入时占用的内存。
- 如果一天的数据太大，不适合放在一个文件中，缩短时间范围，或者缩小 `match[]` 选择器的范围。
- 集群版要从每个租户各自的地址分别导出。

### 导入 GreptimeDB

下面的 Go 程序从标准输入读取导出的数据，再用 Remote Write 写入 GreptimeDB。程序保留陈旧标记（staleness marker）和无穷值，并把指标名和标签名中不支持的字符替换为下划线。

<details>
<summary><code>main.go</code></summary>

```go
// vm2greptime reads VictoriaMetrics JSON line exports from stdin and writes
// them to GreptimeDB through the Prometheus Remote Write API.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"

	"github.com/golang/snappy"
	"github.com/prometheus/prometheus/prompb"
)

type exportLine struct {
	Metric     map[string]string `json:"metric"`
	Values     []any             `json:"values"`
	Timestamps []int64           `json:"timestamps"`
}

func main() {
	url := flag.String("url", "http://localhost:4000/v1/prometheus/write?db=public", "GreptimeDB remote write URL")
	user := flag.String("user", "", "username, if authentication is enabled")
	password := flag.String("password", "", "password, if authentication is enabled")
	batchSamples := flag.Int("batch-samples", 50000, "send a request after reading this many samples")
	flag.Parse()

	var series []prompb.TimeSeries
	samples, total := 0, 0
	flush := func() {
		if len(series) == 0 {
			return
		}
		if err := send(*url, *user, *password, series); err != nil {
			log.Fatal(err)
		}
		total += samples
		series, samples = series[:0], 0
	}

	decoder := json.NewDecoder(bufio.NewReader(os.Stdin))
	for {
		var line exportLine
		if err := decoder.Decode(&line); err == io.EOF {
			break
		} else if err != nil {
			log.Fatalf("parse export line: %v", err)
		}
		if len(line.Values) != len(line.Timestamps) {
			log.Fatalf("values and timestamps differ in length for %v", line.Metric)
		}

		ts := prompb.TimeSeries{Labels: labels(line.Metric)}
		for i, v := range line.Values {
			value, err := sampleValue(v)
			if err != nil {
				log.Fatalf("%v: %v", line.Metric, err)
			}
			ts.Samples = append(ts.Samples, prompb.Sample{Value: value, Timestamp: line.Timestamps[i]})
		}
		series = append(series, ts)
		samples += len(ts.Samples)
		if samples >= *batchSamples {
			flush()
		}
	}
	flush()
	log.Printf("wrote %d samples", total)
}

var (
	invalidMetricChars = regexp.MustCompile(`[^a-zA-Z0-9_:]`)
	invalidLabelChars  = regexp.MustCompile(`[^a-zA-Z0-9_]`)
)

// labels replaces characters that Prometheus does not allow in metric and
// label names with underscores.
func labels(metric map[string]string) []prompb.Label {
	out := make([]prompb.Label, 0, len(metric))
	for name, value := range metric {
		if name == "__name__" {
			value = invalidMetricChars.ReplaceAllString(value, "_")
		}
		name = invalidLabelChars.ReplaceAllString(name, "_")
		out = append(out, prompb.Label{Name: name, Value: value})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// Prometheus staleness marker. VictoriaMetrics exports it as null.
var staleNaN = math.Float64frombits(0x7ff0000000000002)

// sampleValue restores staleness markers and parses infinities, which
// VictoriaMetrics exports as strings.
func sampleValue(v any) (float64, error) {
	switch v := v.(type) {
	case nil:
		return staleNaN, nil
	case float64:
		return v, nil
	case string:
		return strconv.ParseFloat(v, 64)
	default:
		return 0, fmt.Errorf("unexpected sample value %v", v)
	}
}

func send(url, user, password string, series []prompb.TimeSeries) error {
	data, err := (&prompb.WriteRequest{Timeseries: series}).Marshal()
	if err != nil {
		return err
	}
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(snappy.Encode(nil, data)))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-protobuf")
	req.Header.Set("Content-Encoding", "snappy")
	req.Header.Set("X-Prometheus-Remote-Write-Version", "0.1.0")
	if user != "" {
		req.SetBasicAuth(user, password)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode/100 != 2 {
		body, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("remote write failed: %s: %s", resp.Status, body)
	}
	return nil
}
```

</details>

在空目录中将程序保存为 `main.go`，然后编译：

```bash
go mod init vm2greptime
go get github.com/prometheus/prometheus/prompb github.com/golang/snappy
go build -o vm2greptime .
```

逐个导入文件。如果开启了鉴权，加上 `-user` 和 `-password`：

```bash
set -o pipefail
gunzip -c vm-2026-12-01.jsonl.gz | ./vm2greptime \
  -url 'http://localhost:4000/v1/prometheus/write?db=public'
```

程序完成后打印写入的样本数，遇到错误立即退出。
GreptimeDB 对同一序列、同一时间戳只保留一个样本，重叠部分不会重复，中断后也可以重新导入同一个文件。

## 比对查询结果

在两个系统上用同一时间点执行同一条表达式。先比对样本数：

```bash
QUERY='sum(count_over_time(up[1d]))'
TIME='2026-12-02T00:00:00Z'

curl -G "http://localhost:8428/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"

curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"
```

数据完整时，两边的值相等。在双写开始之前、之后，以及包含切换时刻的时间范围内各比对一次，并覆盖重要仪表盘和告警用到的指标。
比对的时间点至少取一分钟之前，因为 VictoriaMetrics 默认不返回最近 30 秒的数据（`-search.latencyOffset`）。
如果 VictoriaMetrics 设置了 `-dedup.minScrapeInterval`，双写期间它的样本数会更少，因为 GreptimeDB 保留收到的每个样本。这段时间不比对样本数，直接比对实际使用的表达式。

然后用 `/api/v1/query_range` 和相同的 `start`、`end`、`step` 执行实际使用的表达式。以下两处差异属于正常情况：

- `rate()` 和 `increase()` 的值略有不同。PromQL 会[外推](https://prometheus.io/docs/prometheus/latest/querying/functions/#increase)到窗口边界；MetricsQL 不做外推，并且会用到窗口之前的最后一个样本。
- GreptimeDB 会在 `rate()` 等函数的结果中保留 `__name__` 标签。

## 将查询切换到 GreptimeDB

### 改写 MetricsQL 查询

GreptimeDB 执行 PromQL。查询中只有 MetricsQL 支持的部分需要改写：

| MetricsQL | PromQL |
| --- | --- |
| `rate(http_requests_total)` | `rate(http_requests_total[5m])`；在 Grafana 中使用 `[$__rate_interval]` |
| `http_requests_total{instance="a" or instance="b"}` | `http_requests_total{instance=~"a\|b"}` |
| `sum(errors_total) default 0` | `sum(errors_total) or vector(0)` |
| `median(node_load1)` | `quantile(0.5, node_load1)` |
| `node_memory_bytes > 1Gi` | `node_memory_bytes > 1073741824` |
| `rate(http_requests_total[5m]) keep_metric_names` | `rate(http_requests_total[5m])` |
| `WITH` 模板 | 在查询中展开模板 |

### 转换 vmrange 直方图

使用 VictoriaMetrics 客户端库的应用，暴露的直方图可能采用 `vmrange` 桶；PromQL 的 `histogram_quantile()` 读取的是 `le` 桶。

对于新数据，修改应用，改为暴露使用 `le` 桶的 Prometheus 直方图，并换用新的名称，例如 `request_duration_seconds_le`，让新数据和转换后的历史数据属于同一个指标。
对于历史数据，用 `vmalert` 在 VictoriaMetrics 中转换，并把结果写入 GreptimeDB。创建 `buckets.yml`，每个直方图对应一条规则：

```yaml
groups:
  - name: buckets
    interval: 15s
    rules:
      - record: request_duration_seconds_le_bucket
        expr: prometheus_buckets(request_duration_seconds_bucket)
```

将 `interval` 设为抓取间隔，然后以回放模式运行 `vmalert`：

```bash
vmalert -rule=buckets.yml \
  -datasource.url=http://localhost:8428 \
  -remoteWrite.url='http://localhost:4000/v1/prometheus/write?db=public' \
  -remoteWrite.disablePathAppend \
  -replay.timeFrom=2026-12-01T00:00:00Z \
  -replay.timeTo=2026-12-15T00:00:00Z
```

查询新指标：`histogram_quantile(0.9, sum by (le) (rate(request_duration_seconds_le_bucket[5m])))`。

### PromQL 客户端

把脚本和工具中的基础地址从 `http://<victoriametrics>:8428` 改为 `http://<greptimedb>:4000/v1/prometheus`，后面的 `/api/v1/query_range` 等路径不变。
支持的接口见 [Prometheus HTTP API](/user-guide/query-data/promql.md#prometheus-http-api)。

### Grafana

1. 新增一个 [Prometheus 数据源](/user-guide/integrations/grafana.md#prometheus-数据源)，地址为 `http://<greptimedb>:4000/v1/prometheus`。
2. 复制一份仪表盘，选择新数据源，在相同时间范围内与原仪表盘对比。使用 VictoriaMetrics 数据源插件的面板也要换成 Prometheus 数据源。
3. 把 `label_values(<label>)` 形式的变量改为 `label_values(<metric>, <label>)`。
4. 切换其余仪表盘。

### 记录规则和告警规则

[vmalert](/user-guide/integrations/vmalert.md) 可以用同样的规则文件在 GreptimeDB 上计算。先改写其中的 MetricsQL 表达式，再迁移规则：

1. 新建一个用于比对的数据库，例如 `vmalert_check`。另外启动一个从 GreptimeDB 读取数据的 `vmalert`，加上 `-notifier.blackhole`，并在 `-remoteWrite.url` 中设置 `db=vmalert_check`。
2. 将其中的 `ALERTS` 序列和记录规则生成的指标与 VictoriaMetrics 中的结果比对。
3. 重启新的 `vmalert`，将 `-remoteWrite.url` 改为正式数据库，并把 `-notifier.blackhole` 换成 `-notifier.url=<alertmanager_url>`，然后记下时间。`-external.label` 的值与原来的 `vmalert` 保持一致，Alertmanager 才会把两个实例发出的告警视为同一条。
4. `vmalert` 重启后会重新计算 `for` 时长。等新的 `vmalert` 运行时间超过规则中最长的 `for` 时长，再停止原来的 `vmalert`。
5. 如果原来的 `vmalert` 只把结果写入 VictoriaMetrics，将记录规则生成的指标[导出并导入](#迁移历史数据)，截止到刚才记下的时间。

## 完成切换

满足以下条件后即可完成切换：

- 比对过的各个时间范围，样本数一致。
- 仪表盘和脚本都已从 GreptimeDB 读取数据。
- 规则已在 GreptimeDB 上运行，且运行时间超过规则中最长的 `for` 时长。
- GreptimeDB 的 TTL 与要求的保留时长一致。

然后从 `vmagent` 和 Prometheus 中移除 VictoriaMetrics 的地址。从 `vmagent` 中移除时，同时删除其他参数中为该位置填写的空值。

## 回滚

停止写入之前，VictoriaMetrics 仍有完整数据，因此把这一步放在最后。回滚步骤如下：

1. 在 Grafana 中选回原来的数据源，恢复脚本中的基础地址。
2. 停止从 GreptimeDB 读取数据的 `vmalert`，启动原来的 `vmalert`。
3. 保留双写，让 GreptimeDB 在排查期间继续接收数据；如果要终止迁移，则删除 GreptimeDB 的地址。

## 相关文档

- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md)
- [PromQL](/user-guide/query-data/promql.md)
- [写入语义](/user-guide/ingest-data/write-semantics.md)
- [GreptimeDB 与 VictoriaMetrics 对比](https://greptime.cn/compare/victoria-stack)
