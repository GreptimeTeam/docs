---
keywords: [从 Prometheus 迁移, Prometheus 长期存储, Remote Write, Remote Read, PromQL, Grafana, 记录规则, 告警规则, 历史数据回填]
description: 介绍如何用 Remote Write 将 Prometheus 指标迁移到 GreptimeDB，包括双写、历史数据回填、查询结果比对，以及 Grafana 和规则的切换。
---

# 从 Prometheus 迁移

GreptimeDB 支持 Prometheus Remote Write，并通过 Prometheus HTTP API 提供 PromQL 查询。抓取配置和 exporter 不用改，大多数仪表盘和规则也可以沿用。
迁移后，指标可以存放在对象存储中，保留时长不再受 Prometheus 单机磁盘限制；同一份数据还可以用 SQL 查询，并与日志、链路数据关联。

| 正在使用的功能 | 迁移后 | 需要的改动 |
| --- | --- | --- |
| 抓取配置、服务发现、exporter | 保持不变 | 无 |
| Remote Write 1.0 和 2.0 | 直接可用 | 在 `remote_write` 中加入 GreptimeDB 的地址 |
| 原生直方图 | 使用 Remote Write 2.0 写入 | [开启原生直方图发送](/user-guide/ingest-data/for-observability/prometheus.md#原生直方图) |
| PromQL | 通过 Prometheus HTTP API 执行 | 选择器以指标名开头；对照[已知差异](/user-guide/query-data/promql.md#v130-已知差异)检查查询 |
| Grafana 仪表盘 | 继续使用 Prometheus 类型的数据源 | 修改数据源地址；标签变量写成 `label_values(<metric>, <label>)` |
| 记录规则 | 规则文件不变 | 留在 Prometheus 中执行，或改由 [vmalert](/user-guide/integrations/vmalert.md) 执行 |
| 告警规则和 Alertmanager | 规则文件和 Alertmanager 不变 | 留在 Prometheus 中执行，或改由 vmalert 执行 |
| 历史数据 | 通过 Remote Read 复制 | 运行[回填程序](#迁移历史数据) |

迁移分四步：双写、复制历史数据、比对查询结果、把查询切换到 GreptimeDB。最后一步之前，查询和告警仍由 Prometheus 提供。

## 迁移之前

- [安装 GreptimeDB](/getting-started/installation/overview.md)，准备好 HTTP 地址、数据库名和用户名密码。本文以 `localhost:4000` 和 `public` 数据库为例。
- 先设置保留时长，再导入历史数据。如果 [TTL](/user-guide/manage-data/overview.md#使用-ttl-策略保留数据) 短于历史数据的时间跨度，超出部分导入后会过期。
- 列出所有查询 Prometheus 的仪表盘、记录规则、告警规则和脚本。

<AnchorAlias id="数据模型的区别" />

### 指标的存储方式

每个指标对应一张表：标签存为 Tag 列，样本时间戳存为时间索引，样本值存为 `greptime_value` 列。
GreptimeDB 面向无限基数设计，并在 10 亿基数下完成了测试，迁移前不需要删减标签或预先聚合。
完整的对应关系见[数据模型](/user-guide/ingest-data/for-observability/prometheus.md#data-model)。

<AnchorAlias id="prometheus-remote-write" />

## 双写 Prometheus 和 GreptimeDB

在 `prometheus.yml` 中加入 GreptimeDB：

```yaml
remote_write:
  - url: http://localhost:4000/v1/prometheus/write?db=public
    # 如果开启了鉴权，设置用户名和密码。
    # basic_auth:
    #   username: <username>
    #   password: <password>
```

重新加载配置或重启 Prometheus。此后每个新样本既存入本地，也发送到 GreptimeDB，记录规则的结果和 `ALERTS` 序列也会一并发送。

记下重新加载的时间，回填历史数据时要覆盖到这个时间点。

确认数据已经写入：

```bash
curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=count(up)"
```

如果 Prometheus 配置了 `external_labels`，Remote Write 会把这些标签加到 GreptimeDB 的每条序列上；直接查询 Prometheus 时，结果中没有这些标签。

攒批、超时等 Remote Write 调优方法见[性能优化](/user-guide/ingest-data/for-observability/prometheus.md#性能优化)。

## 迁移历史数据

Prometheus 可以通过 Remote Read API 读取本地 TSDB 中的数据。下面的 Go 程序用 Remote Read 读出指定时间范围内的全部序列，再用 Remote Write 写入 GreptimeDB。
程序复制浮点样本，包括经典直方图和 summary；读到原生直方图时报错退出。

<details>
<summary><code>main.go</code></summary>

```go
// prom2greptime reads samples from Prometheus through Remote Read and writes
// them to GreptimeDB through Remote Write.
package main

import (
	"bytes"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/golang/snappy"
	"github.com/prometheus/prometheus/prompb"
)

func main() {
	from := flag.String("from", "http://localhost:9090/api/v1/read", "Prometheus Remote Read URL")
	to := flag.String("to", "http://localhost:4000/v1/prometheus/write?db=public", "GreptimeDB Remote Write URL")
	user := flag.String("user", "", "GreptimeDB username, if authentication is enabled")
	password := flag.String("password", "", "GreptimeDB password, if authentication is enabled")
	start := flag.String("start", "", "start of the time range, inclusive, in RFC 3339 format")
	end := flag.String("end", "", "end of the time range, exclusive, in RFC 3339 format")
	window := flag.Duration("window", 10*time.Minute, "time range of each read request")
	batchSamples := flag.Int("batch-samples", 50000, "send a write request after collecting this many samples")
	flag.Parse()

	startTime, err := time.Parse(time.RFC3339, *start)
	if err != nil {
		log.Fatalf("-start: %v", err)
	}
	endTime, err := time.Parse(time.RFC3339, *end)
	if err != nil {
		log.Fatalf("-end: %v", err)
	}
	if !startTime.Before(endTime) {
		log.Fatal("-start must be earlier than -end")
	}
	if *window < time.Millisecond {
		log.Fatal("-window must be at least 1ms")
	}

	total := 0
	for t := startTime; t.Before(endTime); t = t.Add(*window) {
		stop := t.Add(*window)
		if stop.After(endTime) {
			stop = endTime
		}
		series, err := read(*from, t.UnixMilli(), stop.UnixMilli()-1)
		if err != nil {
			log.Fatalf("read window starting at %s: %v", t.Format(time.RFC3339), err)
		}

		samples := 0
		var batch []prompb.TimeSeries
		flush := func() {
			if len(batch) == 0 {
				return
			}
			if err := write(*to, *user, *password, batch); err != nil {
				log.Fatalf("write window starting at %s: %v", t.Format(time.RFC3339), err)
			}
			total += samples
			batch, samples = nil, 0
		}
		for _, ts := range series {
			if len(ts.Histograms) > 0 {
				log.Fatalf("native histograms are not supported: %v", ts.Labels)
			}
			batch = append(batch, *ts)
			samples += len(ts.Samples)
			if samples >= *batchSamples {
				flush()
			}
		}
		flush()
		log.Printf("finished window starting at %s, %d samples written", t.Format(time.RFC3339), total)
	}
}

func read(url string, startMs, endMs int64) ([]*prompb.TimeSeries, error) {
	req := prompb.ReadRequest{
		Queries: []*prompb.Query{{
			StartTimestampMs: startMs,
			EndTimestampMs:   endMs,
			Matchers:         []*prompb.LabelMatcher{{Type: prompb.LabelMatcher_RE, Name: "__name__", Value: ".+"}},
		}},
	}
	data, err := req.Marshal()
	if err != nil {
		return nil, err
	}
	body, err := post(url, "", "", "X-Prometheus-Remote-Read-Version", data)
	if err != nil {
		return nil, err
	}
	if body, err = snappy.Decode(nil, body); err != nil {
		return nil, err
	}
	var resp prompb.ReadResponse
	if err := resp.Unmarshal(body); err != nil {
		return nil, err
	}
	return resp.Results[0].Timeseries, nil
}

func write(url, user, password string, series []prompb.TimeSeries) error {
	data, err := (&prompb.WriteRequest{Timeseries: series}).Marshal()
	if err != nil {
		return err
	}
	_, err = post(url, user, password, "X-Prometheus-Remote-Write-Version", data)
	return err
}

func post(url, user, password, versionHeader string, data []byte) ([]byte, error) {
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(snappy.Encode(nil, data)))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-protobuf")
	req.Header.Set("Content-Encoding", "snappy")
	req.Header.Set(versionHeader, "0.1.0")
	if user != "" {
		req.SetBasicAuth(user, password)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode/100 != 2 {
		return nil, fmt.Errorf("%s: %s", resp.Status, body)
	}
	return body, nil
}
```

</details>

在空目录中将程序保存为 `main.go`，然后编译：

```bash
go mod init prom2greptime
go get github.com/prometheus/prometheus/prompb github.com/golang/snappy
go build -o prom2greptime .
```

`-start` 设为需要保留的最早时间，`-end` 设为开启 Remote Write 之后几分钟，让两段数据有所重叠：

```bash
./prom2greptime \
  -from "http://localhost:9090/api/v1/read" \
  -to "http://localhost:4000/v1/prometheus/write?db=public" \
  -start 2026-12-01T00:00:00Z \
  -end 2026-12-15T08:05:00Z
```

GreptimeDB 对同一序列、同一时间戳只保留一个样本，重叠部分不会重复。
程序中断后也可以直接重跑：日志会打印每个已完成窗口的起始时间，把 `-start` 设为最后一个窗口的起始时间即可继续。

每个窗口对应一次 Remote Read 请求。如果 Prometheus 报告查询超出样本数上限，或者内存占用过高，调小 `-window`。

## 比对查询结果

在两个系统上用同一时间点执行同一条表达式。先比对样本数：

```bash
QUERY='sum(count_over_time(up[1d]))'
TIME='2026-12-14T00:00:00Z'

curl -G "http://localhost:9090/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"

curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"
```

数据完整时，两边的值相等。建议覆盖以下内容：

- 时间范围：开启 Remote Write 之前、之后，以及包含切换时刻的各一段。
- 指标：重要仪表盘和告警用到的指标。
- 表达式：用 `/api/v1/query_range` 和相同的 `start`、`end`、`step` 执行实际使用的表达式。

比对范围查询的输出时，忽略 `external_labels` 和 `__name__` 标签。GreptimeDB 会在 `rate()` 等函数的结果中保留 `__name__`。

## 将查询切换到 GreptimeDB

<AnchorAlias id="prometheus-http-api-与-promql" />

### PromQL 客户端

把脚本和工具中的基础地址从 `http://<prometheus>:9090` 改为 `http://<greptimedb>:4000/v1/prometheus`，后面的 `/api/v1/query_range` 等路径不变。
支持的接口见 [Prometheus HTTP API](/user-guide/query-data/promql.md#prometheus-http-api)。

<AnchorAlias id="使用-grafana-可视化数据" />

### Grafana

1. 新增一个 [Prometheus 数据源](/user-guide/integrations/grafana.md#prometheus-数据源)，地址为 `http://<greptimedb>:4000/v1/prometheus`。
2. 复制一份仪表盘，选择新数据源，在相同时间范围内与原仪表盘对比。
3. 把 `label_values(<label>)` 形式的变量改为 `label_values(<metric>, <label>)`。
4. 切换其余仪表盘。

### 记录规则和告警规则

规则可以放在两个地方执行：

- **留在 Prometheus。** Prometheus 用本地数据计算规则，并把结果发送到 GreptimeDB。规则不用改，本地数据的保留时长只需覆盖规则中最长的时间范围。
- **迁移到 vmalert。** [vmalert](/user-guide/integrations/vmalert.md) 读取同样的规则文件，在 GreptimeDB 上计算，并写回记录规则的结果。这样规则可以使用整个保留周期内的数据，也可以覆盖多个 Prometheus 实例的数据。

迁移规则的步骤：

1. 新建一个用于比对的数据库，例如 `vmalert_check`。以 `-notifier.blackhole` 启动 vmalert，并在 `-remoteWrite.url` 中设置 `db=vmalert_check`，避免它的结果与 Prometheus 发送的结果混在一起。
2. 比对两个数据库中的 `ALERTS` 序列和记录规则生成的指标。vmalert 会加上 `alertgroup` 标签，值为规则组的名称。
3. 重启 vmalert，将 `-remoteWrite.url` 改为正式数据库，并把 `-notifier.blackhole` 换成 `-notifier.url=<alertmanager_url>`。加上 `-disableAlertgroupLabel`，并把 `-external.label` 设为 Prometheus 的 `external_labels`，Alertmanager 才会把两者发出的告警视为同一条。
4. vmalert 重启后会重新计算 `for` 时长。等 vmalert 运行时间超过规则中最长的 `for` 时长，再从 Prometheus 中移除这些规则。

如果规则用到了 `absent_over_time()` 或 `first_over_time()`，把它留在 Prometheus 中执行。需要检查的表达式见[已知差异](/user-guide/query-data/promql.md#v130-已知差异)。

## 完成切换

满足以下条件后即可完成切换：

- 比对过的各个时间范围，样本数一致。
- 仪表盘和脚本都已从 GreptimeDB 读取数据。
- 规则已在最终位置运行，且运行时间超过规则中最长的 `for` 时长。
- GreptimeDB 的 TTL 与要求的保留时长一致。

然后缩减 Prometheus 的本地存储：

- 规则留在 Prometheus 时，调小 `--storage.tsdb.retention.time`。
- 规则由 vmalert 执行时，让 Prometheus 以 [agent 模式](https://prometheus.io/docs/prometheus/latest/prometheus_agent/)运行，或者换成 [Grafana Alloy](/user-guide/ingest-data/for-observability/alloy.md)。两者都只负责抓取和转发样本。

## 回滚

缩短保留时长之前，Prometheus 仍有完整数据，因此把这一步放在最后。回滚步骤如下：

1. 在 Grafana 中选回原来的数据源，恢复脚本中的基础地址。
2. 如果规则已迁移到 vmalert，停止 vmalert，并在 Prometheus 中重新加载规则。
3. 保留 `remote_write`，让 GreptimeDB 在排查期间继续接收数据；如果要终止迁移，则删除这项配置。

<AnchorAlias id="参考阅读" />

## 相关文档

- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md)
- [PromQL](/user-guide/query-data/promql.md)
- [写入语义](/user-guide/ingest-data/write-semantics.md)
- [如何配置 GreptimeDB 作为 Prometheus 的长期存储](https://greptime.cn/blogs/2024-08-09-prometheus-backend-tutorial)
- [Scale Prometheus：K8s 部署 GreptimeDB 集群作为 Prometheus 长期存储](https://greptime.cn/blogs/2024-10-07-scale-prometheus)
- [「用户故事」从 Thanos 到 GreptimeDB，我们实现了 Prometheus 高效长期存储](https://greptime.cn/blogs/2024-10-16-thanos-migration-to-greptimedb)
