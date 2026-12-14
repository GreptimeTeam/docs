---
keywords: [migrate from VictoriaMetrics, vmagent, remote write, MetricsQL, PromQL, metrics migration]
description: Guide to migrating from VictoriaMetrics to GreptimeDB, including dual-write with vmagent, exporting historical data, importing it through Prometheus Remote Write, and switching PromQL queries.
---

# Migrate from VictoriaMetrics

This guide explains how to migrate metrics from VictoriaMetrics to GreptimeDB.
GreptimeDB accepts Prometheus Remote Write, including the VictoriaMetrics variant sent by `vmagent`, and serves PromQL through the Prometheus HTTP API.
A migration consists of three steps:

1. Write new data to both VictoriaMetrics and GreptimeDB.
2. Export historical data from VictoriaMetrics and import it into GreptimeDB.
3. Move dashboards, alerting rules, and other query clients to GreptimeDB, then stop writing to VictoriaMetrics.

## Before you start the migration

Review the current VictoriaMetrics deployment:

* Identify every writer, such as `vmagent`, Prometheus `remote_write`, or `vmalert` recording rules. This guide covers writers that use Prometheus Remote Write. Data ingested through other VictoriaMetrics APIs, such as InfluxDB line protocol, Graphite, or OpenTSDB, also arrives in VictoriaMetrics as Prometheus-style time series, so it can be backfilled with the same export and import steps. For new data from these writers, configure the corresponding [GreptimeDB ingestion protocol](/user-guide/ingest-data/overview.md); its table schema differs from tables created by Remote Write.
* Map each VictoriaMetrics cluster tenant to a GreptimeDB database. Create the databases before writing to them; GreptimeDB rejects writes to a database that does not exist.
* Compare the VictoriaMetrics `-retentionPeriod` with the [TTL](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies) you plan to set in GreptimeDB.
* Find queries that use MetricsQL extensions. GreptimeDB evaluates PromQL, so these queries must be rewritten. See [Switch queries and alerts](#switch-queries-and-alerts).

## Data model in difference

VictoriaMetrics and Prometheus share a data model: a time series is identified by its metric name and labels, and each sample has a millisecond timestamp and a float value.
GreptimeDB stores Remote Write data in the [metric engine](/user-guide/ingest-data/for-observability/prometheus.md#data-model), with one table per metric:

| VictoriaMetrics | GreptimeDB |
| --- | --- |
| Metric name (`__name__`) | Table name |
| Labels | String tag columns |
| Sample value | `greptime_value` column of type `DOUBLE` |
| Sample timestamp | `greptime_timestamp` time index of type `TIMESTAMP(3)` |
| Cluster tenant (`accountID` or `accountID:projectID`) | Database, selected with the `db` parameter |
| `-retentionPeriod` | Database or table TTL |

GreptimeDB creates a table on the first write of each metric and adds a tag column when a new label appears.

## Database connection information

The following table maps each VictoriaMetrics endpoint to its GreptimeDB counterpart.
Replace the host names, ports, tenant IDs, and the database name with your own values.

| Purpose | VictoriaMetrics single-node | VictoriaMetrics cluster | GreptimeDB |
| --- | --- | --- | --- |
| Remote Write | `http://<victoriametrics>:8428/api/v1/write` | `http://<vminsert>:8480/insert/<accountID>/prometheus/api/v1/write` | `http://<greptimedb>:4000/v1/prometheus/write?db=<db>` |
| Prometheus query API, such as a Grafana data source | `http://<victoriametrics>:8428` | `http://<vmselect>:8481/select/<accountID>/prometheus` | `http://<greptimedb>:4000/v1/prometheus` |
| Data export | `http://<victoriametrics>:8428/api/v1/export` | `http://<vmselect>:8481/select/<accountID>/prometheus/api/v1/export` | Not applicable |

If [authentication](/user-guide/deployments-administration/authentication/overview.md) is enabled in GreptimeDB, use HTTP Basic authentication for both writes and queries.

## Write to VictoriaMetrics and GreptimeDB at the same time

Keep VictoriaMetrics as the primary system and add GreptimeDB as a second Remote Write destination.
After every `vmagent` and Prometheus instance writes to GreptimeDB, record the time. This time ends the backfill range: data collected before a writer was switched exists only in VictoriaMetrics, so the range must cover the last writer that was switched. A later end time is safe because the import does not create duplicate samples. `vmalert` recording rules are switched later and backfilled separately; see [vmalert](#vmalert).

### vmagent

`vmagent` sends the collected data to every `-remoteWrite.url`, and keeps a separate queue for each URL:

```shell
vmagent \
  -promscrape.config=/etc/vmagent/scrape.yml \
  -remoteWrite.url=http://<victoriametrics>:8428/api/v1/write \
  -remoteWrite.url='http://<greptimedb>:4000/v1/prometheus/write?db=public'
```

GreptimeDB supports the [VictoriaMetrics Remote Write protocol](/user-guide/ingest-data/for-observability/prometheus.md#victoriametrics-remote-write), and `vmagent` selects it automatically.
Per-URL flags such as `-remoteWrite.basicAuth.username` and `-remoteWrite.basicAuth.password` apply to the `-remoteWrite.url` in the same position. If only GreptimeDB requires authentication, pass an empty value for the VictoriaMetrics URL.

By default, `vmagent` replicates data to every `-remoteWrite.url`. If `-remoteWrite.shardByURL` is enabled, `vmagent` distributes series across the URLs instead, and adding GreptimeDB moves part of the series away from VictoriaMetrics. Do not add GreptimeDB to such a `vmagent`; run a separate `vmagent` that writes only to GreptimeDB.

### Prometheus

Add GreptimeDB as a second `remote_write` entry in `prometheus.yml`:

```yaml
remote_write:
- url: http://<victoriametrics>:8428/api/v1/write
- url: http://<greptimedb>:4000/v1/prometheus/write?db=public
# Uncomment and set credentials if authentication is enabled
#  basic_auth:
#    username: greptime_user
#    password: greptime_pwd
```

See [Prometheus remote write configuration](/user-guide/ingest-data/for-observability/prometheus.md#remote-write-configuration) for other GreptimeDB options.

## Export data from VictoriaMetrics

The `/api/v1/export` API returns raw samples in JSON lines. Each line contains the samples of one time series:

```json
{"metric":{"__name__":"up","job":"node_exporter","instance":"localhost:9100"},"values":[0,1,1],"timestamps":[1765670400000,1765670415000,1765670430000]}
```

Export the time range that ends at the time recorded in [Write to VictoriaMetrics and GreptimeDB at the same time](#write-to-victoriametrics-and-greptimedb-at-the-same-time). Run the export after the writers have delivered their queued data to VictoriaMetrics.
The following command exports all time series for one day and compresses the output:

```shell
curl --fail -H 'Accept-Encoding: gzip' http://<victoriametrics>:8428/api/v1/export \
  -d 'match[]={__name__!=""}' \
  -d 'start=2026-12-01T00:00:00Z' \
  -d 'end=2026-12-02T00:00:00Z' \
  -d 'max_rows_per_line=10000' \
  > vm-2026-12-01.jsonl.gz
```

* `--fail` makes `curl` exit with an error instead of saving an error response to the file.
* `max_rows_per_line` splits a long time series across several lines, which limits the memory use and request size of the import.
* Use a narrower `match[]` selector or a shorter time range to split a large export into several files. The duration of each export request is limited by the VictoriaMetrics `-search.maxExportDuration` flag.
* VictoriaMetrics deduplicates the exported data according to its `-dedup.minScrapeInterval` flag.
* For a VictoriaMetrics cluster, send the request to the `vmselect` export URL of each tenant.

## Import data into GreptimeDB

The following Go program reads exported JSON lines from standard input and writes them to GreptimeDB through Prometheus Remote Write.
Save it as `main.go`:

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

Build the program:

```shell
go mod init vm2greptime
go get github.com/prometheus/prometheus/prompb github.com/golang/snappy
go build -o vm2greptime .
```

Import an export file:

```shell
set -o pipefail
gunzip -c vm-2026-12-01.jsonl.gz | ./vm2greptime \
  -url 'http://<greptimedb>:4000/v1/prometheus/write?db=public'
```

With `pipefail`, the command exits with a nonzero status if decompression fails, for example because an export file is truncated.
Add `-user` and `-password` if authentication is enabled. The program behaves as follows:

* It writes staleness markers, which VictoriaMetrics exports as `null`, as Prometheus staleness markers at their original timestamps, so PromQL stops returning a series after its marker. It writes `"Infinity"` and `"-Infinity"` as infinite floats.
* It sends a request after it reads `-batch-samples` samples (default `50000`). Because it adds each export line as a whole, a request can exceed this number by up to one line. `max_rows_per_line` in the export command limits the size of a line.
* It stops at the first failed request. GreptimeDB keeps one sample for each series and timestamp, so you can rerun the same file, and an export that overlaps the dual-write period does not create duplicate samples.

## Verify the migration

Compare the data in both systems before switching queries.
Count the samples of a metric in GreptimeDB with SQL:

```sql
SELECT count(*) FROM up WHERE greptime_timestamp >= '2026-12-01T00:00:00Z' AND greptime_timestamp < '2026-12-02T00:00:00Z';
```

Run the same PromQL query against both query APIs and compare the results:

```shell
for url in http://<victoriametrics>:8428 http://<greptimedb>:4000/v1/prometheus; do
  curl -s "$url/api/v1/query_range" \
    --data-urlencode 'query=sum by (job) (rate(http_requests_total[5m]))' \
    -d 'start=2026-12-01T00:00:00Z' -d 'end=2026-12-02T00:00:00Z' -d 'step=5m'
done
```

## Switch queries and alerts

### Grafana

Change the Prometheus data source URL to `http://<greptimedb>:4000/v1/prometheus` and set the database with the `x-greptime-db-name` header.
See [Prometheus data source](/user-guide/integrations/grafana.md#prometheus-data-source) for the complete settings.

### MetricsQL queries

GreptimeDB evaluates PromQL, not MetricsQL. Queries that use MetricsQL extensions return an error, for example:

| MetricsQL query | Error in GreptimeDB | PromQL rewrite |
| --- | --- | --- |
| `rate(http_requests_total)` | `expected type matrix in call to function 'rate', got vector` | `rate(http_requests_total[5m])` |
| `rollup_rate(http_requests_total[5m])` | `unknown function with name 'rollup_rate'` | Use the corresponding PromQL functions, such as `rate`, `min_over_time`, and `max_over_time` |
| `rate(http_requests_total[5m]) keep_metric_names` | `invalid promql query` | Remove the modifier and check the labels of the result |

MetricsQL also adds syntax such as `WITH` templates and additional functions.
Test every dashboard panel and rule against GreptimeDB, and see the [PromQL limitations](/user-guide/query-data/promql.md#limitations) for differences from Prometheus.

### vmalert

Point the `vmalert` data source and Remote Write URLs to GreptimeDB.
See [vmalert](/user-guide/integrations/vmalert.md) for the required flags.

Recording rule results written before the switch exist only in VictoriaMetrics. After the switch, export the series that the recording rules produce, up to the switch time, and import them as described in [Import data into GreptimeDB](#import-data-into-greptimedb).

### Stop writing to VictoriaMetrics

After dashboards and alerts work with GreptimeDB and the historical data, including recording rule results, has been imported, remove the VictoriaMetrics URL from `vmagent` and Prometheus.
Keep VictoriaMetrics until you no longer need to compare results.
