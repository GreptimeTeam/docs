---
keywords: [migrate from Prometheus, Prometheus long-term storage, Remote Write, Remote Read, PromQL, Grafana, recording rules, alerting rules, backfill]
description: Migrate Prometheus metrics to GreptimeDB with Remote Write, backfill historical samples, compare query results, and switch Grafana dashboards and rules.
---

# Migrate from Prometheus

GreptimeDB accepts Prometheus Remote Write and serves PromQL through the Prometheus HTTP API, so scrape configurations, exporters, and most dashboards and rules stay as they are.
After the migration, metrics can be kept in object storage, so retention is no longer tied to the disk of a Prometheus server. The same data can be queried with SQL and joined with logs and traces.

| What you use | After migration | What to change |
| --- | --- | --- |
| Scrape configuration, service discovery, exporters | Works as is | Nothing |
| Remote Write 1.0 and 2.0 | Works as is | Add the GreptimeDB URL to `remote_write` |
| Native histograms | Supported with Remote Write 2.0 | [Enable native histogram sending](/user-guide/ingest-data/for-observability/prometheus.md#native-histograms) |
| PromQL | Runs through the Prometheus HTTP API | Start each selector with a metric name. Check queries against the [known differences](/user-guide/query-data/promql.md#known-differences-in-v130). |
| Grafana dashboards | Keep the Prometheus data source type | Change the data source URL. Write label variables as `label_values(<metric>, <label>)`. |
| Recording rules | Rule files stay the same | Keep them in Prometheus, or run them in [vmalert](/user-guide/integrations/vmalert.md) |
| Alerting rules and Alertmanager | Rule files and Alertmanager stay the same | Keep them in Prometheus, or run them in vmalert |
| Historical samples | Copied through Remote Read | Run the [backfill program](#migrate-historical-data) |

The migration has four stages: write to both systems, copy the history, compare query results, and switch reads to GreptimeDB. Prometheus continues to serve queries and alerts until the last stage.

## Before you start the migration

- [Install GreptimeDB](/getting-started/installation/overview.md), and note the HTTP address, the database name, and the credentials. This guide uses `localhost:4000` and the `public` database.
- Set the retention period before you import history. A [TTL](/user-guide/manage-data/overview.md#manage-data-retention-with-ttl-policies) shorter than the history expires the imported samples.
- List the dashboards, recording rules, alerting rules, and scripts that query Prometheus.

<AnchorAlias id="data-model-in-difference" />

### How metrics are stored

Each metric becomes a table. Labels become tag columns, the sample timestamp becomes the time index, and the sample value is stored in `greptime_value`.
GreptimeDB is designed for unbounded cardinality and has been tested at a cardinality of 1 billion, so labels do not need to be dropped or aggregated before the migration.
See [Data Model](/user-guide/ingest-data/for-observability/prometheus.md#data-model) for the full mapping.

<AnchorAlias id="prometheus-remote-write" />

## Write to Prometheus and GreptimeDB at the same time

Add GreptimeDB to `prometheus.yml`:

```yaml
remote_write:
  - url: http://localhost:4000/v1/prometheus/write?db=public
    # Set the credentials if authentication is enabled.
    # basic_auth:
    #   username: <username>
    #   password: <password>
```

Reload or restart Prometheus. From then on, Prometheus stores each new sample locally and sends it to GreptimeDB. The results of recording rules and the `ALERTS` series are sent as well.

Record the time of the reload. It is the end of the range that the backfill has to cover.

Check that samples arrive:

```bash
curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=count(up)"
```

If Prometheus defines `external_labels`, Remote Write adds these labels to every series in GreptimeDB. Queries sent to Prometheus itself do not return them.

For Remote Write tuning, including batching and timeouts, see [Performance tuning](/user-guide/ingest-data/for-observability/prometheus.md#performance-tuning).

## Migrate historical data

Prometheus serves its local TSDB through the Remote Read API. The following Go program reads all series in a time range through Remote Read and writes them to GreptimeDB through Remote Write.
It copies float samples, including classic histograms and summaries, and stops with an error if it reads a native histogram.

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

Save the program as `main.go` in an empty directory and build it:

```bash
go mod init prom2greptime
go get github.com/prometheus/prometheus/prompb github.com/golang/snappy
go build -o prom2greptime .
```

Set `-start` to the oldest sample to keep, and `-end` to a few minutes after the time when Remote Write was enabled, so that the two ranges overlap:

```bash
./prom2greptime \
  -from "http://localhost:9090/api/v1/read" \
  -to "http://localhost:4000/v1/prometheus/write?db=public" \
  -start 2026-12-01T00:00:00Z \
  -end 2026-12-15T08:05:00Z
```

Samples in the overlap are stored once, because GreptimeDB keeps one sample for each series and timestamp.
For the same reason, the program can be run again after an interruption. The log prints the start of each finished window; set `-start` to the last one to continue.

Each window is one Remote Read request. Reduce `-window` if Prometheus reports that a query exceeds its sample limit or if memory usage is too high.

## Compare query results

Evaluate the same expression at the same time in both systems. Start with the number of samples:

```bash
QUERY='sum(count_over_time(up[1d]))'
TIME='2026-12-14T00:00:00Z'

curl -G "http://localhost:9090/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"

curl -G "http://localhost:4000/v1/prometheus/api/v1/query" \
  --data-urlencode "query=$QUERY" --data-urlencode "time=$TIME"
```

The two values are equal when the range is complete. Repeat the check for:

- One time range before Remote Write was enabled, one after it, and one that contains the switch.
- The metrics behind your most important dashboards and alerts.
- The expressions themselves, with `/api/v1/query_range` and the same `start`, `end`, and `step`.

When you compare the output of range queries, ignore `external_labels` and the `__name__` label. GreptimeDB keeps `__name__` in the results of functions such as `rate()`.

## Switch reads to GreptimeDB

<AnchorAlias id="prometheus-http-api-and-promql" />

### PromQL clients

Change the base URL of scripts and tools from `http://<prometheus>:9090` to `http://<greptimedb>:4000/v1/prometheus`. The API paths after the base URL, such as `/api/v1/query_range`, stay the same.
See [Prometheus HTTP API](/user-guide/query-data/promql.md#prometheus-http-api) for the supported endpoints.

<AnchorAlias id="visualize-data-using-grafana" />

### Grafana

1. Add a second [Prometheus data source](/user-guide/integrations/grafana.md#prometheus-data-source) that points to `http://<greptimedb>:4000/v1/prometheus`.
2. Duplicate a dashboard, select the new data source, and compare it with the original over the same time range.
3. Change variables in the form `label_values(<label>)` to `label_values(<metric>, <label>)`.
4. Switch the remaining dashboards.

### Recording and alerting rules

Choose where the rules run:

- **Keep them in Prometheus.** Prometheus evaluates the rules on its local data and sends the results to GreptimeDB. Nothing changes, and Prometheus needs only enough local retention for the longest range used in a rule.
- **Move them to vmalert.** [vmalert](/user-guide/integrations/vmalert.md) reads the same rule files, evaluates them against GreptimeDB, and writes recording rule results back. Rules can then cover the full retention period and data from several Prometheus servers.

To move the rules:

1. Create a database for the comparison, such as `vmalert_check`. Start vmalert with `-notifier.blackhole`, and set `db=vmalert_check` in `-remoteWrite.url`, so that its results do not mix with those sent by Prometheus.
2. Compare the `ALERTS` series and the recorded metrics in the two databases. vmalert adds an `alertgroup` label with the name of the rule group.
3. Restart vmalert with the production database in `-remoteWrite.url`, and replace `-notifier.blackhole` with `-notifier.url=<alertmanager_url>`. Add `-disableAlertgroupLabel`, and set `-external.label` to the `external_labels` of Prometheus, so that Alertmanager recognizes the alerts of both as the same.
4. Keep the rules in Prometheus until vmalert has run for longer than the longest `for` duration, and then remove them. A restarted vmalert starts the `for` duration again.

Keep a rule in Prometheus if it uses `absent_over_time()` or `first_over_time()`. The [known differences](/user-guide/query-data/promql.md#known-differences-in-v130) list the expressions to check.

## Cut over

Complete the cutover when all of the following are true:

- Sample counts match for every range that you compared.
- Dashboards and scripts read from GreptimeDB.
- The rules have run in their final location for longer than the longest `for` duration.
- The TTL in GreptimeDB matches the required retention period.

Then reduce the local storage of Prometheus:

- If the rules stay in Prometheus, shorten `--storage.tsdb.retention.time`.
- If the rules run in vmalert, run Prometheus in [agent mode](https://prometheus.io/docs/prometheus/latest/prometheus_agent/), or replace it with [Grafana Alloy](/user-guide/ingest-data/for-observability/alloy.md). Both only scrape and forward samples.

## Roll back

Prometheus holds the full data until you shorten its retention, so do that last. To roll back:

1. Select the original data source in Grafana, and restore the base URL in scripts.
2. If the rules moved to vmalert, stop vmalert and load the rules in Prometheus again.
3. Leave `remote_write` enabled to keep GreptimeDB up to date while you investigate, or remove it to stop the migration.

<AnchorAlias id="reference" />

## Related documentation

- [Prometheus Remote Write](/user-guide/ingest-data/for-observability/prometheus.md)
- [PromQL](/user-guide/query-data/promql.md)
- [Write semantics](/user-guide/ingest-data/write-semantics.md)
- [Setting Up GreptimeDB for Long-Term Prometheus Storage](https://greptime.com/blogs/2024-08-09-prometheus-backend-tutorial)
- [Scale Prometheus - Deploying GreptimeDB Cluster as Long-Term Storage for Prometheus in K8s](https://greptime.com/blogs/2024-10-07-scale-prometheus)
- [User Story — Why We Switched from Thanos to GreptimeDB for Prometheus Long-Term Storage](https://greptime.com/blogs/2024-10-16-thanos-migration-to-greptimedb)
