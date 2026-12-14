---
keywords: [从 VictoriaMetrics 迁移, vmagent, Remote Write, MetricsQL, PromQL, 指标迁移]
description: 介绍如何从 VictoriaMetrics 迁移到 GreptimeDB，包括使用 vmagent 双写、导出历史数据、通过 Prometheus Remote Write 导入，以及切换 PromQL 查询。
---

# 从 VictoriaMetrics 迁移

本指南介绍如何将指标数据从 VictoriaMetrics 迁移到 GreptimeDB。
GreptimeDB 支持 Prometheus Remote Write，包括 `vmagent` 使用的 VictoriaMetrics 变体协议，并通过 Prometheus HTTP API 提供 PromQL 查询。
迁移分为三步：

1. 将新数据同时写入 VictoriaMetrics 和 GreptimeDB。
2. 从 VictoriaMetrics 导出历史数据并导入 GreptimeDB。
3. 将仪表盘、告警规则和其他查询端切换到 GreptimeDB，然后停止向 VictoriaMetrics 写入。

## 迁移前的准备

梳理当前的 VictoriaMetrics 部署：

* 列出所有写入端，例如 `vmagent`、Prometheus `remote_write` 或 `vmalert` 记录规则。本指南覆盖使用 Prometheus Remote Write 的写入端。通过 VictoriaMetrics 其他接口写入的数据（如 InfluxDB 行协议、Graphite、OpenTSDB）在 VictoriaMetrics 中同样以 Prometheus 风格的时间序列存储，历史数据可以用相同的导出和导入步骤迁移。这些写入端的新数据请改用对应的 [GreptimeDB 写入协议](/user-guide/ingest-data/overview.md)，其表结构与 Remote Write 创建的表不同。
* 将 VictoriaMetrics 集群的每个租户对应到一个 GreptimeDB 数据库。数据库需要预先创建，写入不存在的数据库会被拒绝。
* 对照 VictoriaMetrics 的 `-retentionPeriod`，规划 GreptimeDB 的 [TTL](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据)。
* 找出使用 MetricsQL 扩展的查询。GreptimeDB 执行的是 PromQL，这些查询需要改写，详见[切换查询和告警](#切换查询和告警)。

## 数据模型的区别

VictoriaMetrics 与 Prometheus 的数据模型相同：时间序列由指标名和标签唯一确定，每个样本包含毫秒级时间戳和浮点值。
GreptimeDB 将 Remote Write 数据存储在 [metric engine](/user-guide/ingest-data/for-observability/prometheus.md#数据模型) 中，每个指标对应一张表：

| VictoriaMetrics | GreptimeDB |
| --- | --- |
| 指标名（`__name__`） | 表名 |
| 标签 | 字符串类型的 Tag 列 |
| 样本值 | `DOUBLE` 类型的 `greptime_value` 列 |
| 样本时间戳 | `TIMESTAMP(3)` 类型的时间索引 `greptime_timestamp` |
| 集群租户（`accountID` 或 `accountID:projectID`） | 数据库，通过 `db` 参数指定 |
| `-retentionPeriod` | 数据库或表的 TTL |

每个指标首次写入时，GreptimeDB 自动建表；出现新标签时自动添加 Tag 列。

## 数据库连接信息

下表列出 VictoriaMetrics 各端点在 GreptimeDB 中对应的端点。
请将主机名、端口、租户 ID 和数据库名替换为实际值。

| 用途 | VictoriaMetrics 单机版 | VictoriaMetrics 集群版 | GreptimeDB |
| --- | --- | --- | --- |
| Remote Write | `http://<victoriametrics>:8428/api/v1/write` | `http://<vminsert>:8480/insert/<accountID>/prometheus/api/v1/write` | `http://<greptimedb>:4000/v1/prometheus/write?db=<db>` |
| Prometheus 查询 API，如 Grafana 数据源 | `http://<victoriametrics>:8428` | `http://<vmselect>:8481/select/<accountID>/prometheus` | `http://<greptimedb>:4000/v1/prometheus` |
| 数据导出 | `http://<victoriametrics>:8428/api/v1/export` | `http://<vmselect>:8481/select/<accountID>/prometheus/api/v1/export` | 不适用 |

如果 GreptimeDB 启用了[鉴权](/user-guide/deployments-administration/authentication/overview.md)，写入和查询都使用 HTTP Basic 认证。

## 同时写入 VictoriaMetrics 和 GreptimeDB

保留 VictoriaMetrics 作为主系统，将 GreptimeDB 添加为第二个 Remote Write 目标。
所有 `vmagent` 和 Prometheus 实例都开始写入 GreptimeDB 后，记录当前时间，作为历史数据导入范围的截止时间。写入端切换前采集的数据只存在于 VictoriaMetrics 中，因此截止时间必须晚于最后一个写入端的切换时间。截止时间偏晚不影响结果，导入不会产生重复样本。`vmalert` 记录规则稍后切换，并单独补写历史数据，详见 [vmalert](#vmalert)。

### vmagent

`vmagent` 会把采集的数据发送到每个 `-remoteWrite.url`，并为每个 URL 维护独立的队列：

```shell
vmagent \
  -promscrape.config=/etc/vmagent/scrape.yml \
  -remoteWrite.url=http://<victoriametrics>:8428/api/v1/write \
  -remoteWrite.url='http://<greptimedb>:4000/v1/prometheus/write?db=public'
```

GreptimeDB 支持 [VictoriaMetrics Remote Write 协议](/user-guide/ingest-data/for-observability/prometheus.md#victoriametrics-remote-write)，`vmagent` 会自动选用该协议。
`-remoteWrite.basicAuth.username`、`-remoteWrite.basicAuth.password` 等按 URL 生效的参数，按出现顺序对应同一位置的 `-remoteWrite.url`。如果只有 GreptimeDB 需要认证，为 VictoriaMetrics 的 URL 传入空值。

`vmagent` 默认将数据完整复制到每个 `-remoteWrite.url`。如果启用了 `-remoteWrite.shardByURL`，`vmagent` 会把时间序列分散到各个 URL，此时加入 GreptimeDB 会使部分时间序列不再写入 VictoriaMetrics。这种情况下不要在该 `vmagent` 中添加 GreptimeDB，而是另外运行一个只写入 GreptimeDB 的 `vmagent`。

### Prometheus

在 `prometheus.yml` 中将 GreptimeDB 添加为第二个 `remote_write` 条目：

```yaml
remote_write:
- url: http://<victoriametrics>:8428/api/v1/write
- url: http://<greptimedb>:4000/v1/prometheus/write?db=public
# 如果启用了鉴权，取消注释并填写认证信息
#  basic_auth:
#    username: greptime_user
#    password: greptime_pwd
```

GreptimeDB 的其他选项请参考 [Prometheus Remote Write 配置](/user-guide/ingest-data/for-observability/prometheus.md#配置-remote-write)。

## 从 VictoriaMetrics 导出数据

`/api/v1/export` 接口以 JSON Lines 格式返回原始样本，每行包含一条时间序列的样本：

```json
{"metric":{"__name__":"up","job":"node_exporter","instance":"localhost:9100"},"values":[0,1,1],"timestamps":[1765670400000,1765670415000,1765670430000]}
```

导出的时间范围截止到[同时写入 VictoriaMetrics 和 GreptimeDB](#同时写入-victoriametrics-和-greptimedb)中记录的时间。等写入端将队列中积压的数据发送到 VictoriaMetrics 后再导出。
以下命令导出一天内的所有时间序列，并压缩输出：

```shell
curl --fail -H 'Accept-Encoding: gzip' http://<victoriametrics>:8428/api/v1/export \
  -d 'match[]={__name__!=""}' \
  -d 'start=2026-12-01T00:00:00Z' \
  -d 'end=2026-12-02T00:00:00Z' \
  -d 'max_rows_per_line=10000' \
  > vm-2026-12-01.jsonl.gz
```

* `--fail` 使 `curl` 在请求失败时报错退出，而不是将错误响应写入文件。
* `max_rows_per_line` 将长时间序列拆分到多行，限制导入时的内存占用和单个请求的大小。
* 数据量较大时，缩小 `match[]` 选择器或时间范围，分成多个文件导出。单次导出请求的时长受 VictoriaMetrics 的 `-search.maxExportDuration` 参数限制。
* VictoriaMetrics 会按照其 `-dedup.minScrapeInterval` 参数对导出的数据去重。
* VictoriaMetrics 集群版需要分别向每个租户的 `vmselect` 导出地址发送请求。

## 将数据导入 GreptimeDB

以下 Go 程序从标准输入读取导出的 JSON Lines，并通过 Prometheus Remote Write 写入 GreptimeDB。
将其保存为 `main.go`：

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

func labels(metric map[string]string) []prompb.Label {
	out := make([]prompb.Label, 0, len(metric))
	for name, value := range metric {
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

编译程序：

```shell
go mod init vm2greptime
go get github.com/prometheus/prometheus/prompb github.com/golang/snappy
go build -o vm2greptime .
```

导入导出文件：

```shell
set -o pipefail
gunzip -c vm-2026-12-01.jsonl.gz | ./vm2greptime \
  -url 'http://<greptimedb>:4000/v1/prometheus/write?db=public'
```

设置 `pipefail` 后，解压失败（例如导出文件不完整）时命令以非零状态退出。
如果启用了鉴权，添加 `-user` 和 `-password` 参数。程序的行为如下：

* VictoriaMetrics 以 `null` 导出的陈旧标记（staleness marker）按原时间戳写为 Prometheus 陈旧标记，PromQL 查询在标记之后不再返回该时间序列。以 `"Infinity"` 和 `"-Infinity"` 导出的无穷值按浮点无穷写入。
* 读满 `-batch-samples` 个样本（默认为 `50000`）后发送一个请求。程序按整行累积样本，因此一个请求最多比该值多出一行；导出命令中的 `max_rows_per_line` 限制每行的大小。
* 任一请求失败时程序退出。GreptimeDB 对同一时间序列的同一时间戳只保留一个样本，因此可以重新导入同一文件；导出范围与双写时段重叠也不会产生重复样本。

## 验证迁移结果

切换查询前，比较两个系统中的数据。
在 GreptimeDB 中用 SQL 统计某个指标的样本数：

```sql
SELECT count(*) FROM up WHERE greptime_timestamp >= '2026-12-01T00:00:00Z' AND greptime_timestamp < '2026-12-02T00:00:00Z';
```

对两个查询 API 执行相同的 PromQL 查询并比较结果：

```shell
for url in http://<victoriametrics>:8428 http://<greptimedb>:4000/v1/prometheus; do
  curl -s "$url/api/v1/query_range" \
    --data-urlencode 'query=sum by (job) (rate(http_requests_total[5m]))' \
    -d 'start=2026-12-01T00:00:00Z' -d 'end=2026-12-02T00:00:00Z' -d 'step=5m'
done
```

## 切换查询和告警

### Grafana

将 Prometheus 数据源的 URL 改为 `http://<greptimedb>:4000/v1/prometheus`，并通过 `x-greptime-db-name` 请求头指定数据库。
完整配置请参考 [Prometheus 数据源](/user-guide/integrations/grafana.md#prometheus-数据源)。

### MetricsQL 查询

GreptimeDB 执行的是 PromQL 而不是 MetricsQL。使用 MetricsQL 扩展的查询会返回错误，例如：

| MetricsQL 查询 | GreptimeDB 返回的错误 | PromQL 改写 |
| --- | --- | --- |
| `rate(http_requests_total)` | `expected type matrix in call to function 'rate', got vector` | `rate(http_requests_total[5m])` |
| `rollup_rate(http_requests_total[5m])` | `unknown function with name 'rollup_rate'` | 改用对应的 PromQL 函数，如 `rate`、`min_over_time` 和 `max_over_time` |
| `rate(http_requests_total[5m]) keep_metric_names` | `invalid promql query` | 去掉该修饰符，并检查结果中的标签 |

MetricsQL 还提供 `WITH` 模板等语法和更多函数。
请在 GreptimeDB 上逐一测试仪表盘面板和规则，与 Prometheus 的差异请参考 [PromQL 局限](/user-guide/query-data/promql.md#局限)。

### vmalert

将 `vmalert` 的数据源地址和 Remote Write 地址改为 GreptimeDB。
所需参数请参考 [vmalert](/user-guide/integrations/vmalert.md)。

切换前记录规则写入的结果只存在于 VictoriaMetrics 中。切换后，导出记录规则生成的时间序列（截止到切换时间），并按[将数据导入 GreptimeDB](#将数据导入-greptimedb)中的步骤导入。

### 停止写入 VictoriaMetrics

仪表盘和告警在 GreptimeDB 上验证无误、历史数据（包括记录规则的结果）导入完成后，从 `vmagent` 和 Prometheus 中移除 VictoriaMetrics 的地址。
在不再需要对比结果之前，保留 VictoriaMetrics。
