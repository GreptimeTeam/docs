---
keywords: [IoT, MQTT, EMQX, Flow, downsampling, Grafana, sensor data, time series, GreptimeDB]
description: Write device readings from MQTT to GreptimeDB through EMQX, downsample them to one-minute rows with Flow, and query them in Grafana.
---

# Store and Downsample MQTT Device Readings

A cold-storage company keeps frozen goods at -18 °C in rooms across two cities.
Each room has a sensor that reports temperature, humidity, and battery level over MQTT every two seconds.
At 2 a.m., someone leaves a door open. The operator on duty needs to see which room is warming up and since when,
and the quality team needs the temperature history of every room for years.

In this tutorial, EMQX receives the readings and writes them to GreptimeDB.
A Flow downsamples them to one row per device per minute for the long-term history, and Grafana shows both views.

## Architecture Overview

```mermaid
flowchart LR
  devices[Sensors] -- MQTT --> emqx[EMQX<br/>rule and GreptimeDB action]
  emqx -- gRPC --> raw[(device_readings<br/>90 days)]
  raw --> flow[Flow] --> summary[(device_readings_1m<br/>2 years)]
  raw --> grafana[Grafana]
  summary --> grafana
```

## Prerequisites

- A new GreptimeDB instance with an empty data directory, running in [standalone mode](/getting-started/installation/greptimedb-standalone.md) on the default ports. The tutorial changes and drops tables in the `public` database. If GreptimeDB already runs on this machine, stop it and start the new instance from another directory, so that it has its own `greptimedb_data`
- The EMQX package for your platform from the [EMQX 6.3.4 release](https://github.com/emqx/emqx/releases/tag/6.3.4).
  A single node includes the GreptimeDB data integration and starts without a license key.
  The [EMQX license](https://github.com/emqx/emqx/blob/6.3.4/LICENSE) describes the terms for production use.
- Python 3 and a MySQL client
- Grafana with the [GreptimeDB data source plugin](/user-guide/integrations/grafana.md#greptimedb-data-source-plugin)

Tested on macOS with the following versions:

| Component | Version |
| --- | --- |
| GreptimeDB | v1.4.0-beta.2 and v1.4.0-nightly-20261223 |
| EMQX | 6.3.4 |
| paho-mqtt | 2.2.0 |
| Grafana | 13.4.1 |
| GreptimeDB data source plugin | 3.1.0 |

Create a working directory, and extract the EMQX package into its `emqx` subdirectory.
The macOS package is a `.zip` file. On Linux, download the `.tar.gz` file and extract it with `tar`:

```bash
mkdir iot-tutorial && cd iot-tutorial
unzip -q <path-to-emqx-package>.zip -d emqx
```

## Create the Tables and the Flow

Create `schema.sql`:

```sql
CREATE TABLE device_readings (
  site STRING,
  device_id STRING,
  temperature DOUBLE,
  humidity DOUBLE,
  battery BIGINT,
  ts TIMESTAMP(3) TIME INDEX,
  PRIMARY KEY (site, device_id)
) WITH (
  ttl = '90d'
);

CREATE TABLE device_readings_1m (
  site STRING,
  device_id STRING,
  avg_temperature DOUBLE,
  min_temperature DOUBLE,
  max_temperature DOUBLE,
  avg_humidity DOUBLE,
  min_battery BIGINT,
  readings BIGINT,
  time_window TIMESTAMP(3) TIME INDEX,
  update_at TIMESTAMP(3),
  PRIMARY KEY (site, device_id)
) WITH (
  ttl = '730d'
);

CREATE FLOW device_readings_1m_flow
SINK TO device_readings_1m
EXPIRE AFTER '1 day'::INTERVAL
AS
SELECT
  site,
  device_id,
  avg(temperature) AS avg_temperature,
  min(temperature) AS min_temperature,
  max(temperature) AS max_temperature,
  avg(humidity) AS avg_humidity,
  min(battery) AS min_battery,
  count(*) AS readings,
  date_bin('1 minute'::INTERVAL, ts) AS time_window
FROM device_readings
GROUP BY site, device_id, time_window;
```

You can use the same table design in production:

- `site` and `device_id` form the primary key, which identifies a device. Together with the time index, it identifies a reading.
  When MQTT QoS 1 delivers a message twice, the second copy overwrites the first, and the table keeps one row.
- `ts` is the time at which the device took the reading, in milliseconds. A device that was offline can send its buffered readings later, and they are stored at the right time.
- `temperature` and `humidity` are `DOUBLE`, and `battery` is `BIGINT`. These types match the values that EMQX writes.
- `ttl` deletes raw readings after 90 days and one-minute rows after two years.

`EXPIRE AFTER '1 day'` lets the Flow recompute windows for readings that arrive up to one day late.
Set it to the longest time a device can be offline, and keep it shorter than the TTL of `device_readings`.

Run the file:

```bash
mysql -h 127.0.0.1 -P 4002 public < schema.sql
```

## Connect EMQX to GreptimeDB

Devices publish to `sites/<site>/devices/<device_id>/readings`. The payload is JSON:

```json
{"ts": 1798400356760, "temperature": -5.99, "humidity": 66.3, "battery": 98}
```

Create `greptimedb.hocon`, which defines a connector, an action, and a rule:

```hocon
connectors.greptimedb.cold_chain {
  server = "127.0.0.1:4001"
  dbname = "public"
  ts_column = "ts"
}

actions.greptimedb.device_readings {
  connector = "cold_chain"
  parameters {
    precision = ms
    write_syntax = "device_readings,site=${site},device_id=${device_id} temperature=${p.temperature},humidity=${p.humidity},battery=${p.battery}i ${p.ts}"
  }
}

rule_engine.rules.device_readings {
  sql = """
    SELECT
      nth(2, tokens(topic, '/')) AS site,
      nth(4, tokens(topic, '/')) AS device_id,
      json_decode(payload) AS p
    FROM "sites/+/devices/+/readings"
  """
  actions = ["greptimedb:device_readings"]
}
```

- The connector writes over gRPC, port `4001`. `ts_column` names the time index column.
- The rule takes `site` and `device_id` from the topic and decodes the payload.
- The action maps each message to a row in line protocol syntax: table, tags, fields, and timestamp. The `i` suffix writes `battery` as an integer. `precision = ms` is the unit of `ts`.

Start EMQX and load the configuration. `conf load` needs an absolute path:

```bash
emqx/bin/emqx start
emqx/bin/emqx ctl conf load "$PWD/greptimedb.hocon"
```

```text
load connectors on cluster ok
load actions on cluster ok
load rule_engine on cluster ok
```

You can create the same objects in the EMQX Dashboard. See [Ingest MQTT Data into GreptimeDB](https://docs.emqx.com/en/emqx/latest/data-integration/data-bridge-greptimedb.html).

## Send Device Readings

Create `devices.py`, which simulates six rooms. After 90 seconds, the door of `hangzhou-room-2` is left open:

```python
"""Simulate cold-room sensors. Usage: python devices.py SECONDS"""
import json
import random
import sys
import time

import paho.mqtt.client as mqtt

SITES = {"hangzhou": 3, "shanghai": 3}
INTERVAL = 2
duration = int(sys.argv[1]) if len(sys.argv) > 1 else 300

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="cold-room-simulator")
client.connect("127.0.0.1", 1883)
client.loop_start()

start = time.time()
sent = 0
while time.time() - start < duration:
    elapsed = time.time() - start
    for site, rooms in SITES.items():
        for n in range(1, rooms + 1):
            device_id = f"{site}-room-{n}"
            temperature = random.gauss(-18, 0.3)
            # Someone leaves the door of hangzhou-room-2 open after 90 seconds.
            if device_id == "hangzhou-room-2" and elapsed > 90:
                temperature += min((elapsed - 90) * 0.1, 12)
            reading = {
                "ts": int(time.time() * 1000),
                "temperature": round(temperature, 2),
                "humidity": round(random.gauss(65, 2), 1),
                "battery": 100 - n,
            }
            topic = f"sites/{site}/devices/{device_id}/readings"
            client.publish(topic, json.dumps(reading), qos=1).wait_for_publish()
            sent += 1
    time.sleep(INTERVAL)

client.loop_stop()
client.disconnect()
print(f"sent {sent} readings")
```

Install the MQTT client, and run the script for four minutes:

```bash
python3 -m venv venv
venv/bin/pip install paho-mqtt==2.2.0
venv/bin/python devices.py 240
```

```text
sent 720 readings
```

Connect to GreptimeDB:

```bash
mysql -h 127.0.0.1 -P 4002 public
```

Check that all readings have arrived:

```sql
SELECT count(*) AS readings, count(DISTINCT device_id) AS devices
FROM device_readings;
```

```text
+----------+---------+
| readings | devices |
+----------+---------+
|      720 |       6 |
+----------+---------+
```

```sql
SELECT * FROM device_readings ORDER BY ts DESC LIMIT 6;
```

```text
+----------+-----------------+-------------+----------+---------+-------------------------+
| site     | device_id       | temperature | humidity | battery | ts                      |
+----------+-----------------+-------------+----------+---------+-------------------------+
| shanghai | shanghai-room-1 |       -18.1 |     60.2 |      99 | 2026-12-27 19:39:16.761 |
| shanghai | shanghai-room-3 |      -18.04 |     65.3 |      97 | 2026-12-27 19:39:16.761 |
| shanghai | shanghai-room-2 |         -18 |     65.7 |      98 | 2026-12-27 19:39:16.761 |
| hangzhou | hangzhou-room-3 |      -18.09 |     63.2 |      97 | 2026-12-27 19:39:16.761 |
| hangzhou | hangzhou-room-1 |      -17.89 |       61 |      99 | 2026-12-27 19:39:16.760 |
| hangzhou | hangzhou-room-2 |       -5.99 |     66.3 |      98 | 2026-12-27 19:39:16.760 |
+----------+-----------------+-------------+----------+---------+-------------------------+
```

`hangzhou-room-2` is at -5.99 °C. The other rooms are at about -18 °C.

## Query the Downsampled Data

The Flow updates `device_readings_1m` about once a minute. Run it immediately to include the latest readings:

```sql
ADMIN FLUSH_FLOW('device_readings_1m_flow');
```

```sql
SELECT device_id, readings,
  round(avg_temperature, 2) AS avg_t,
  max_temperature AS max_t,
  time_window
FROM device_readings_1m
WHERE site = 'hangzhou'
ORDER BY device_id, time_window;
```

```text
+-----------------+----------+--------+--------+---------------------+
| device_id       | readings | avg_t  | max_t  | time_window         |
+-----------------+----------+--------+--------+---------------------+
| hangzhou-room-1 |       21 | -17.94 |  -17.3 | 2026-12-27 19:35:00 |
| hangzhou-room-1 |       30 | -17.99 | -17.67 | 2026-12-27 19:36:00 |
| hangzhou-room-1 |       30 | -18.04 | -17.55 | 2026-12-27 19:37:00 |
| hangzhou-room-1 |       30 |    -18 | -17.41 | 2026-12-27 19:38:00 |
| hangzhou-room-1 |        9 | -17.92 | -17.65 | 2026-12-27 19:39:00 |
| hangzhou-room-2 |       21 |  -17.9 | -17.15 | 2026-12-27 19:35:00 |
| hangzhou-room-2 |       30 | -17.91 | -17.34 | 2026-12-27 19:36:00 |
| hangzhou-room-2 |       30 | -13.85 |  -11.2 | 2026-12-27 19:37:00 |
| hangzhou-room-2 |       30 |  -8.06 |  -5.47 | 2026-12-27 19:38:00 |
| hangzhou-room-2 |        9 |  -6.13 |  -5.86 | 2026-12-27 19:39:00 |
| hangzhou-room-3 |       21 | -18.03 | -17.49 | 2026-12-27 19:35:00 |
| hangzhou-room-3 |       30 |    -18 |  -17.5 | 2026-12-27 19:36:00 |
| hangzhou-room-3 |       30 | -17.97 | -17.36 | 2026-12-27 19:37:00 |
| hangzhou-room-3 |       30 | -18.02 | -17.25 | 2026-12-27 19:38:00 |
| hangzhou-room-3 |        9 | -17.81 | -17.49 | 2026-12-27 19:39:00 |
+-----------------+----------+--------+--------+---------------------+
```

Thirty readings become one row, and `max_temperature` keeps the peak that an average hides.

Find the rooms that were warmer than -15 °C, and since when:

```sql
SELECT site, device_id,
  max(max_temperature) AS peak,
  min(time_window) AS above_since
FROM device_readings_1m
WHERE max_temperature > -15
GROUP BY site, device_id
ORDER BY peak DESC;
```

```text
+----------+-----------------+-------+---------------------+
| site     | device_id       | peak  | above_since         |
+----------+-----------------+-------+---------------------+
| hangzhou | hangzhou-room-2 | -5.47 | 2026-12-27 19:37:00 |
+----------+-----------------+-------+---------------------+
```

## Handle Late and Duplicate Readings

A sensor that loses its network connection sends its buffered readings after it reconnects.
Create `late.py`, which sends five readings from one hour ago, each of them twice:

```python
import json
import time

import paho.mqtt.publish as publish

topic = "sites/hangzhou/devices/hangzhou-room-1/readings"
# The start of the minute one hour ago, so all readings fall in one window
start = (int(time.time()) // 60 - 60) * 60_000
messages = []
for i in range(5):
    reading = {
        "ts": start + i * 1000,
        "temperature": -18.0,
        "humidity": 60.0,
        "battery": 99,
    }
    messages.append((topic, json.dumps(reading), 1, False))

publish.multiple(messages * 2, hostname="127.0.0.1", port=1883)
```

Run it:

```bash
venv/bin/python late.py
```

```sql
ADMIN FLUSH_FLOW('device_readings_1m_flow');

SELECT device_id, time_window, readings, avg_temperature
FROM device_readings_1m
WHERE time_window < now() - '30 minutes'::INTERVAL;
```

```text
+-----------------+---------------------+----------+-----------------+
| device_id       | time_window         | readings | avg_temperature |
+-----------------+---------------------+----------+-----------------+
| hangzhou-room-1 | 2026-12-27 19:03:00 |        5 |             -18 |
+-----------------+---------------------+----------+-----------------+
```

The Flow computed the window from one hour ago, and `readings` is 5 although the script sent 10 messages.

## Build the Grafana Panels

Add a GreptimeDB data source with the server address `http://localhost:4000` and the database `public`. If Grafana runs in a container, see [Connection settings](/user-guide/integrations/grafana.md#connection-settings) for the address.
For each of the following panels, open **Explore** and select the **GreptimeDB** data source.
Then set **Editor Type** to **SQL Editor**, select the **Query Type**, paste the query, and click **Run Query**.
To put the result on a dashboard, click **Add**.

**Temperature by room** (**Time Series**). The plugin draws one line per `device_id`:

```sql no-run
SELECT time_window AS time, device_id, avg_temperature
FROM device_readings_1m
WHERE $__timeFilter(time_window)
ORDER BY time;
```

The line of `hangzhou-room-2` climbs away from the other five.
A one-month view reads 43,200 rows per device from this table, compared with about 1.3 million raw readings.

**Rooms above -15 °C** (**Table**):

```sql no-run
SELECT site, device_id,
  max(max_temperature) AS peak,
  min(time_window) AS above_since
FROM device_readings_1m
WHERE $__timeFilter(time_window) AND max_temperature > -15
GROUP BY site, device_id
ORDER BY peak DESC;
```

**Latest reading per device** (**Table**). The first rows are the devices that have been silent the longest, which points to dead batteries and lost connections:

```sql no-run
SELECT site, device_id,
  last_value(temperature ORDER BY ts) AS temperature,
  last_value(battery ORDER BY ts) AS battery,
  max(ts) AS last_seen
FROM device_readings
WHERE $__timeFilter(ts)
GROUP BY site, device_id
ORDER BY last_seen;
```

`$__timeFilter` limits each query to the time range selected in Grafana.

## Clean Up

Stop EMQX:

```bash
emqx/bin/emqx stop
```

Remove the Flow and the tables:

```sql
DROP FLOW device_readings_1m_flow;
DROP TABLE device_readings_1m;
DROP TABLE device_readings;
```

Delete the `iot-tutorial` directory.

## Next Steps

- Choose tags and indexes for more devices and metrics with [Design Your Table Schema](/user-guide/deployments-administration/performance-tuning/design-table.md).
- Learn more about [managing Flows](/user-guide/flow-computation/manage-flow.md).
- See the other ways to [ingest IoT data](/user-guide/ingest-data/for-iot/overview.md), such as SDKs, Kafka, and InfluxDB line protocol.
