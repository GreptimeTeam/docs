---
keywords: [IoT, 物联网, MQTT, EMQX, Flow, 降采样, Grafana, 传感器数据, 时序数据, GreptimeDB]
description: 通过 EMQX 将 MQTT 设备读数写入 GreptimeDB，用 Flow 降采样为每分钟一行，并在 Grafana 中查询。
---

# 存储 MQTT 设备读数并降采样

一家冷链仓储公司在两座城市设有冷库，库温要求保持在 -18 °C。
每间冷库有一个传感器，每两秒通过 MQTT 上报温度、湿度和电量。
凌晨两点，有人忘了关门。值班人员要知道哪间冷库在升温、从什么时候开始，
质量部门则需要查询每间冷库几年内的温度历史。

本教程使用 EMQX 接收读数并写入 GreptimeDB，
用 Flow 将读数降采样为每台设备每分钟一行，作为长期历史数据，再用 Grafana 展示实时和历史数据。

## 架构概览

```mermaid
flowchart LR
  devices[传感器] -- MQTT --> emqx[EMQX<br/>规则和 GreptimeDB 动作]
  emqx -- gRPC --> raw[(device_readings<br/>保留 90 天)]
  raw --> flow[Flow] --> summary[(device_readings_1m<br/>保留两年)]
  raw --> grafana[Grafana]
  summary --> grafana
```

## 前提条件

- 一个新的 GreptimeDB 实例，数据目录为空，以[单机模式](/getting-started/installation/greptimedb-standalone.md)运行，使用默认端口。本教程会修改和删除 `public` 数据库中的表。如果本机已在运行 GreptimeDB，先停止它，再从另一个目录启动新实例，使用独立的 `greptimedb_data`
- 从 [EMQX 6.3.4 发布页](https://github.com/emqx/emqx/releases/tag/6.3.4)下载对应平台的 EMQX 安装包。
  单节点即包含 GreptimeDB 数据集成，启动时不需要 license key。
  生产使用条款请参考 [EMQX 许可证](https://github.com/emqx/emqx/blob/6.3.4/LICENSE)。
- Python 3 和 MySQL 客户端
- 已安装 [GreptimeDB 数据源插件](/user-guide/integrations/grafana.md#greptimedb-数据源插件)的 Grafana

本教程在 macOS 上使用以下版本测试通过：

| 组件 | 版本 |
| --- | --- |
| GreptimeDB | v1.4.0-beta.2 和 v1.4.0-nightly-20261223 |
| EMQX | 6.3.4 |
| paho-mqtt | 2.2.0 |
| Grafana | 13.4.1 |
| GreptimeDB 数据源插件 | 3.1.0 |

创建工作目录，并将 EMQX 安装包解压到其中的 `emqx` 子目录。
macOS 安装包是 `.zip` 文件。在 Linux 上请下载 `.tar.gz` 文件，用 `tar` 解压：

```bash
mkdir iot-tutorial && cd iot-tutorial
unzip -q <path-to-emqx-package>.zip -d emqx
```

## 创建表和 Flow

创建 `schema.sql`：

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

这套表设计可以直接用于生产：

- `site` 和 `device_id` 组成主键，标识一台设备。主键加上时间索引标识一条读数。
  MQTT QoS 1 重复投递同一条消息时，后写入的数据覆盖先写入的，表中只保留一行。
- `ts` 是设备采集读数的时间，精度为毫秒。设备离线期间缓存的读数可以稍后补发，并按采集时间存储。
- `temperature` 和 `humidity` 是 `DOUBLE`，`battery` 是 `BIGINT`，与 EMQX 写入的类型一致。
- `ttl` 使原始读数在 90 天后删除，每分钟数据在两年后删除。

`EXPIRE AFTER '1 day'` 使 Flow 能为迟到一天以内的读数重新计算对应的时间窗口。
将它设为设备可能离线的最长时间，并保证小于 `device_readings` 的 TTL。

执行该文件：

```bash
mysql -h 127.0.0.1 -P 4002 public < schema.sql
```

## 将 EMQX 连接到 GreptimeDB

设备向 `sites/<site>/devices/<device_id>/readings` 主题发布 JSON 消息：

```json
{"ts": 1798400356760, "temperature": -5.99, "humidity": 66.3, "battery": 98}
```

创建 `greptimedb.hocon`，定义连接器、动作和规则：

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

- 连接器通过 gRPC 端口 `4001` 写入。`ts_column` 指定时间索引列的列名。
- 规则从主题中取出 `site` 和 `device_id`，并解码消息内容。
- 动作用行协议语法将每条消息映射为一行，依次为表名、tag、field 和时间戳。后缀 `i` 表示以整数写入 `battery`，`precision = ms` 是 `ts` 的单位。

启动 EMQX 并加载配置。`conf load` 需要使用绝对路径：

```bash
emqx/bin/emqx start
emqx/bin/emqx ctl conf load "$PWD/greptimedb.hocon"
```

```text
load connectors on cluster ok
load actions on cluster ok
load rule_engine on cluster ok
```

也可以在 EMQX Dashboard 中创建这些对象，请参考[将 MQTT 数据写入 GreptimeDB](https://docs.emqx.com/zh/emqx/latest/data-integration/data-bridge-greptimedb.html)。

## 发送设备读数

创建 `devices.py`，模拟 6 间冷库。90 秒后，`hangzhou-room-2` 的门一直开着：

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

安装 MQTT 客户端，运行脚本四分钟：

```bash
python3 -m venv venv
venv/bin/pip install paho-mqtt==2.2.0
venv/bin/python devices.py 240
```

```text
sent 720 readings
```

连接 GreptimeDB：

```bash
mysql -h 127.0.0.1 -P 4002 public
```

确认所有读数都已写入：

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

`hangzhou-room-2` 的温度是 -5.99 °C，其他冷库都在 -18 °C 左右。

## 查询降采样数据

Flow 大约每分钟更新一次 `device_readings_1m`。立即执行一次，将最新的读数计算在内：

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

30 条读数合并为一行，`max_temperature` 保留了平均值会掩盖的峰值。

查询哪些冷库的温度超过 -15 °C，以及从什么时候开始：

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

## 处理迟到和重复的读数

传感器断网后会缓存读数，重新连接后再补发。
创建 `late.py`，发送 5 条一小时前的读数，每条发送两次：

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

运行脚本：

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

Flow 计算了一小时前的窗口。脚本发送了 10 条消息，`readings` 为 5。

## 创建 Grafana 面板

添加 GreptimeDB 数据源，服务器地址为 `http://localhost:4000`，数据库为 `public`。如果 Grafana 运行在容器中，服务器地址参见 [Connection 配置](/user-guide/integrations/grafana.md#connection-配置)。
对于以下每个面板，打开 **Explore** 并选择 **GreptimeDB** 数据源，
将 **Editor Type** 设为 **SQL Editor**，选择 **Query Type**，粘贴查询后点击 **Run Query**。
点击 **Add** 可以将结果添加到仪表盘。

**各冷库温度**（**Time Series**）。插件为每个 `device_id` 绘制一条曲线：

```sql no-run
SELECT time_window AS time, device_id, avg_temperature
FROM device_readings_1m
WHERE $__timeFilter(time_window)
ORDER BY time;
```

`hangzhou-room-2` 的曲线持续上升，与另外 5 条明显分开。
查看一个月的数据时，每台设备从该表读取 43,200 行，而原始读数约有 130 万条。

**温度超过 -15 °C 的冷库**（**Table**）：

```sql no-run
SELECT site, device_id,
  max(max_temperature) AS peak,
  min(time_window) AS above_since
FROM device_readings_1m
WHERE $__timeFilter(time_window) AND max_temperature > -15
GROUP BY site, device_id
ORDER BY peak DESC;
```

**每台设备的最新读数**（**Table**）。最久没有上报的设备排在最前面，便于发现电量耗尽或断开连接的设备：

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

`$__timeFilter` 将查询限定在 Grafana 中选择的时间范围内。

## 清理

停止 EMQX：

```bash
emqx/bin/emqx stop
```

删除 Flow 和表：

```sql
DROP FLOW device_readings_1m_flow;
DROP TABLE device_readings_1m;
DROP TABLE device_readings;
```

最后删除 `iot-tutorial` 目录。

## 下一步

- 参考[设计表结构](/user-guide/deployments-administration/performance-tuning/design-table.md)，为更多设备和指标选择 tag 和索引。
- 了解 [Flow 管理](/user-guide/flow-computation/manage-flow.md)。
- 了解其他 [IoT 数据写入方式](/user-guide/ingest-data/for-iot/overview.md)，例如 SDK、Kafka 和 InfluxDB 行协议。
