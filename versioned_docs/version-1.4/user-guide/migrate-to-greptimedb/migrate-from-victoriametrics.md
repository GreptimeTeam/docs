---
keywords: [migrate from VictoriaMetrics, vmagent, vmalert, Remote Write, MetricsQL, PromQL, Grafana, metrics migration, backfill]
description: Migrate metrics from VictoriaMetrics to GreptimeDB with vmagent dual-write, import exported history, compare query results, and switch Grafana dashboards and vmalert rules.
---

# Migrate from VictoriaMetrics

GreptimeDB accepts Prometheus Remote Write, including the VictoriaMetrics variant that `vmagent` sends, and serves PromQL through the Prometheus HTTP API. `vmagent`, `vmalert`, scrape configurations, and exporters stay in place.
After the migration, metrics can be kept in object storage. The same data can be queried with SQL and joined with logs and traces.

| What you use | After migration | What to change |
| --- | --- | --- |
| `vmagent`, scrape configuration, exporters | Works as is | Add the GreptimeDB URL to `-remoteWrite.url` |
| Prometheus with Remote Write | Works as is | Add the GreptimeDB URL to `remote_write` |
| Clients that send InfluxDB, Graphite, or OpenTSDB data to VictoriaMetrics | Keep their protocol | Send the data to `vmagent`, which forwards it as Remote Write |
| PromQL queries | Run through the Prometheus HTTP API | Start each selector with a metric name. Check queries against the [known differences](/user-guide/query-data/promql.md#known-differences-in-v130). |
| MetricsQL extensions | Rewritten in PromQL | See [Rewrite MetricsQL queries](#rewrite-metricsql-queries) |
| Grafana dashboards | Use the Prometheus data source type | Change the data source. Write label variables as `label_values(<metric>, <label>)`. |
| `vmalert` rules and Alertmanager | Rules with PromQL expressions stay the same | Change the data source and Remote Write URLs of `vmalert` |
| Cluster tenants | One database for each tenant | Create the databases before you write to them |
| Historical samples | Copied through the export API | Run the [import program](#migrate-historical-data) |

The migration has four stages: write to both systems, copy the history, compare query results, and switch reads to GreptimeDB. VictoriaMetrics continues to serve queries and alerts until the last stage.

## Before you start the migration

- [Install GreptimeDB](/getting-started/installation/overview.md), and note the HTTP address, the database name, and the credentials. This guide uses `localhost:4000` and the `public` database for GreptimeDB, and `localhost:8428` for VictoriaMetrics.
- Set the retention period before you import history. A [TTL](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies) shorter than the history expires the imported samples. Compare it with `-retentionPeriod` in VictoriaMetrics.
- List the writers, dashboards, recording rules, alerting rules, and scripts that use VictoriaMetrics.
- Check metric and label names. VictoriaMetrics accepts names such as `host.name`; in GreptimeDB, a label name contains only letters, digits, and underscores. If you have other names, [rename them](#rename-unsupported-names) before you write to GreptimeDB.

### How metrics are stored

Each metric becomes a table. Labels become tag columns, the sample timestamp becomes the time index, and the sample value is stored in `greptime_value`.
GreptimeDB is designed for unbounded cardinality and has been tested at a cardinality of 1 billion, so labels do not need to be dropped or aggregated before the migration.
See [Data Model](/user-guide/ingest-data/for-observability/prometheus.md#data-model) for the full mapping.

### Endpoints

| Purpose | Single-node VictoriaMetrics | VictoriaMetrics cluster | GreptimeDB |
| --- | --- | --- | --- |
| Remote Write | `http://<victoriametrics>:8428/api/v1/write` | `http://<vminsert>:8480/insert/<accountID>/prometheus/api/v1/write` | `http://<greptimedb>:4000/v1/prometheus/write?db=<db>` |
| Prometheus HTTP API | `http://<victoriametrics>:8428` | `http://<vmselect>:8481/select/<accountID>/prometheus` | `http://<greptimedb>:4000/v1/prometheus` |
| Export | `http://<victoriametrics>:8428/api/v1/export` | `http://<vmselect>:8481/select/<accountID>/prometheus/api/v1/export` | — |

## Write to VictoriaMetrics and GreptimeDB at the same time

### vmagent

Add GreptimeDB as a second `-remoteWrite.url`. `vmagent` sends all data to each URL and keeps a separate queue for each one:

```shell
vmagent \
  -promscrape.config=/etc/vmagent/scrape.yml \
  -remoteWrite.url='http://localhost:8428/api/v1/write' \
  -remoteWrite.url='http://localhost:4000/v1/prometheus/write?db=public'
```

- **Authentication:** `-remoteWrite.basicAuth.username` and `-remoteWrite.basicAuth.password` apply to the URL in the same position. If only GreptimeDB requires authentication, pass an empty value first: `-remoteWrite.basicAuth.username='' -remoteWrite.basicAuth.username='<username>'`.
- **Sharding:** With `-remoteWrite.shardByURL`, `vmagent` splits the series between the URLs. In this case, run a separate `vmagent` that writes only to GreptimeDB.
- **Clients that write to VictoriaMetrics directly:** Point them to `vmagent`, which accepts the same ingestion protocols. HTTP protocols, including InfluxDB line protocol, use port `8429` by default. For Graphite and OpenTSDB, set `-graphiteListenAddr` or `-opentsdbListenAddr`, and point the clients to that address.

### Rename unsupported names

GreptimeDB rejects a Remote Write request that contains an unsupported label name, and `vmagent` drops the rejected block, including the other series in it. If you have such names, replace the characters with underscores only in the data sent to GreptimeDB. Save the following rules as `greptimedb-relabel.yml`:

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

Then add the file for the second URL, with an empty value for the first one:

```shell
  -remoteWrite.urlRelabelConfig='' \
  -remoteWrite.urlRelabelConfig=greptimedb-relabel.yml
```

For example, `node.load{host.name="a"}` is stored as `node_load{host_name="a"}`. The import program applies the same rule to the history.

Two names must not become the same after the replacement. For example, `node.load` and `node_load` would be written to one table, and samples with the same labels and timestamp would overwrite each other. The following commands print the names that occur more than once after the replacement. Set `START` to the oldest sample to keep:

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

Continue only if both commands finish without an error. VictoriaMetrics returns a limited number of names, set by `-search.maxTagValues` for metric names and `-search.maxTagKeys` for label names. If you have more names than the limit, raise it before you run the check.

If a name is printed, give one of the originals a different name. For example, add this rule before the other rules in `greptimedb-relabel.yml`:

```yaml
- action: replace
  source_labels: [__name__]
  regex: 'node\.load'
  target_label: __name__
  replacement: node_load_legacy
```

Use the same name when you [import the history](#import-into-greptimedb):

```bash
gunzip -c vm-2026-12-01.jsonl.gz |
  sed 's/"__name__":"node\.load"/"__name__":"node_load_legacy"/' |
  ./vm2greptime -url 'http://localhost:4000/v1/prometheus/write?db=public'
```

### Prometheus

If Prometheus writes to VictoriaMetrics directly, add GreptimeDB to `prometheus.yml`:

```yaml
remote_write:
  - url: http://localhost:8428/api/v1/write
  - url: http://localhost:4000/v1/prometheus/write?db=public
    # Set the credentials if authentication is enabled.
    # basic_auth:
    #   username: <username>
    #   password: <password>
```

### Check the new data

Record the time when the last writer starts to send data to GreptimeDB. It is the end of the range that the import has to cover.

Check that samples arrive:

```bash
curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=count(up)"
```

If a metric is missing, search the `vmagent` log for `was rejected`. The message contains the reason that GreptimeDB returned.

## Migrate historical data

### Export from VictoriaMetrics

The [export API](https://docs.victoriametrics.com/victoriametrics/single-server-victoriametrics/#how-to-export-data-in-json-line-format) returns raw samples in JSON lines. The following command exports one day of all series into a compressed file:

```bash
curl --fail -H 'Accept-Encoding: gzip' http://localhost:8428/api/v1/export \
  -d 'match[]={__name__!=""}' \
  -d 'start=2026-12-01T00:00:00Z' \
  -d 'end=2026-12-02T00:00:00Z' \
  -d 'max_rows_per_line=10000' \
  -o vm-2026-12-01.jsonl.gz
```

Repeat the command for each day to keep. Set the end of the last range to a few minutes after the time that you recorded, so that the export and the new data overlap.

- `max_rows_per_line` splits long series into several lines and limits the memory that the import needs.
- If one day is too large for one file, use a shorter time range or a narrower `match[]` selector.
- For a cluster, export each tenant from its own URL.

### Import into GreptimeDB

The following Go program reads an export from standard input and writes it to GreptimeDB through Remote Write. It keeps staleness markers and infinite values, and replaces unsupported characters in metric and label names with underscores.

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

Save the program as `main.go` in an empty directory and build it:

```bash
go mod init vm2greptime
go get github.com/prometheus/prometheus/prompb github.com/golang/snappy
go build -o vm2greptime .
```

Import each file. Add `-user` and `-password` if authentication is enabled:

```bash
set -o pipefail
gunzip -c vm-2026-12-01.jsonl.gz | ./vm2greptime \
  -url 'http://localhost:4000/v1/prometheus/write?db=public'
```

The program prints the number of samples when it finishes, and stops at the first error.
GreptimeDB keeps one sample for each series and timestamp, so samples in the overlap are stored once, and a file can be imported again after an interruption.

## Compare query results

Evaluate the same expression at the same time in both systems. Start with the number of samples:

```bash
QUERY='sum(count_over_time(up[1d]))'
TIME='2026-12-02T00:00:00Z'

curl -G "http://localhost:8428/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"

curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"
```

The two values are equal when the range is complete. Repeat the check for one time range before the dual-write started, one after it, and one that contains the switch, and for the metrics behind your most important dashboards and alerts.
Use a time at least one minute in the past, because VictoriaMetrics leaves the last 30 seconds out of query results by default (`-search.latencyOffset`).
If VictoriaMetrics runs with `-dedup.minScrapeInterval`, it counts fewer samples in the dual-write period, because GreptimeDB keeps every sample that it receives. For that period, compare the expressions that you use instead of the sample counts.

Then compare the expressions that you use, with `/api/v1/query_range` and the same `start`, `end`, and `step`. Two differences are expected:

- `rate()` and `increase()` return slightly different values. PromQL [extrapolates](https://prometheus.io/docs/prometheus/latest/querying/functions/#increase) to the edges of the window. MetricsQL does not extrapolate, and also uses the last sample before the window.
- GreptimeDB keeps the `__name__` label in the results of functions such as `rate()`.

## Switch reads to GreptimeDB

### Rewrite MetricsQL queries

GreptimeDB evaluates PromQL. Rewrite the parts of a query that exist only in MetricsQL:

| MetricsQL | PromQL |
| --- | --- |
| `rate(http_requests_total)` | `rate(http_requests_total[5m])`. In Grafana, use `[$__rate_interval]`. |
| `http_requests_total{instance="a" or instance="b"}` | `http_requests_total{instance=~"a\|b"}` |
| `sum(errors_total) default 0` | `sum(errors_total) or vector(0)` |
| `median(node_load1)` | `quantile(0.5, node_load1)` |
| `node_memory_bytes > 1Gi` | `node_memory_bytes > 1073741824` |
| `rate(http_requests_total[5m]) keep_metric_names` | `rate(http_requests_total[5m])` |
| `WITH` templates | Write the template out in the query |

### Convert vmrange histograms

Applications that use the VictoriaMetrics client libraries can expose histograms with `vmrange` buckets. `histogram_quantile()` in PromQL reads `le` buckets.

For new data, change the application to expose a Prometheus histogram with `le` buckets. Use a new name, such as `request_duration_seconds_le`, so that the new data and the converted history are in the same metric.
For the history, let `vmalert` convert the buckets in VictoriaMetrics and write the result to GreptimeDB. Create `buckets.yml` with one rule for each histogram:

```yaml
groups:
  - name: buckets
    interval: 15s
    rules:
      - record: request_duration_seconds_le_bucket
        expr: prometheus_buckets(request_duration_seconds_bucket)
```

Set `interval` to the scrape interval, and run `vmalert` in replay mode:

```bash
vmalert -rule=buckets.yml \
  -datasource.url=http://localhost:8428 \
  -remoteWrite.url='http://localhost:4000/v1/prometheus/write?db=public' \
  -remoteWrite.disablePathAppend \
  -replay.timeFrom=2026-12-01T00:00:00Z \
  -replay.timeTo=2026-12-15T00:00:00Z
```

Query the new metric with `histogram_quantile(0.9, sum by (le) (rate(request_duration_seconds_le_bucket[5m])))`.

### PromQL clients

Change the base URL of scripts and tools from `http://<victoriametrics>:8428` to `http://<greptimedb>:4000/v1/prometheus`. The API paths after the base URL, such as `/api/v1/query_range`, stay the same.
See [Prometheus HTTP API](/user-guide/query-data/promql.md#prometheus-http-api) for the supported endpoints.

### Grafana

1. Add a [Prometheus data source](/user-guide/integrations/grafana.md#prometheus-data-source) that points to `http://<greptimedb>:4000/v1/prometheus`.
2. Duplicate a dashboard, select the new data source, and compare it with the original over the same time range. Panels that use the VictoriaMetrics data source plugin also need the Prometheus data source.
3. Change variables in the form `label_values(<label>)` to `label_values(<metric>, <label>)`.
4. Switch the remaining dashboards.

### Recording and alerting rules

[vmalert](/user-guide/integrations/vmalert.md) can evaluate the same rule files against GreptimeDB. Rewrite MetricsQL expressions first, and then move the rules:

1. Create a database for the comparison, such as `vmalert_check`. Start a second `vmalert` that reads from GreptimeDB, with `-notifier.blackhole` and `db=vmalert_check` in `-remoteWrite.url`.
2. Compare the `ALERTS` series and the recorded metrics with those in VictoriaMetrics.
3. Restart the second `vmalert` with the production database in `-remoteWrite.url`, and replace `-notifier.blackhole` with `-notifier.url=<alertmanager_url>`. Record the time. Use the same `-external.label` values as the original, so that Alertmanager recognizes the alerts of both instances as the same.
4. Keep the original `vmalert` running until the second one has run for longer than the longest `for` duration, and then stop the original. A restarted `vmalert` starts the `for` duration again.
5. If the original `vmalert` wrote its results only to VictoriaMetrics, [export and import](#migrate-historical-data) the recorded metrics up to the time that you recorded.

## Cut over

Complete the cutover when all of the following are true:

- Sample counts match for every range that you compared.
- Dashboards and scripts read from GreptimeDB.
- The rules have run against GreptimeDB for longer than the longest `for` duration.
- The TTL in GreptimeDB matches the required retention period.

Then remove the VictoriaMetrics URL from `vmagent` and Prometheus. When you remove it from `vmagent`, also remove the empty values that you added for its position in other flags.

## Roll back

VictoriaMetrics holds the full data until you stop writing to it, so do that last. To roll back:

1. Select the original data source in Grafana, and restore the base URL in scripts.
2. Stop the `vmalert` that reads from GreptimeDB, and start the original one.
3. Keep the dual-write to keep GreptimeDB up to date while you investigate, or remove the GreptimeDB URL to stop the migration.

## Related documentation

- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md)
- [PromQL](/user-guide/query-data/promql.md)
- [Write semantics](/user-guide/ingest-data/write-semantics.md)
- [GreptimeDB and VictoriaMetrics compared](https://greptime.com/compare/victoria-stack)
