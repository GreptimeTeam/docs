---
keywords: [AutoMQ, Kafka, Remote WAL, 对象存储, S3, GreptimeDB]
description: 介绍如何使用基于对象存储、兼容 Kafka 的流平台 AutoMQ 作为 GreptimeDB 的 Remote WAL：先用 Docker 在本地试用，再配置集群。
---

# 使用 AutoMQ 作为 Remote WAL

[AutoMQ](https://www.automq.com) 是一个兼容 Kafka 的流平台，数据存储在 S3 等对象存储中。GreptimeDB 通过标准的 `kafka` WAL provider 连接 AutoMQ，不需要任何 AutoMQ 特有的配置项。

AutoMQ 将数据持久化之后，GreptimeDB 才会确认写入。开源版 AutoMQ 把数据持久化到对象存储，需要[数百毫秒](https://docs.automq.com/automq/architecture/s3stream-shared-streaming-storage/wal-storage)。请攒批写入，不要逐行写入。

下图展示了 GreptimeDB 如何将 WAL 写入 AutoMQ，以及崩溃后如何回放：

![GreptimeDB 通过 Kafka 协议将每次写入追加到 AutoMQ，然后才确认写入。AutoMQ 将 WAL 持久化到对象存储。GreptimeDB 将数据 flush 到本地磁盘或对象存储上的数据文件，崩溃后从 AutoMQ 回放 WAL。](/automq-remote-wal.zh.svg)

## 在本地试用

本节使用 Docker 运行 AutoMQ 和单机版 GreptimeDB，然后强制终止 GreptimeDB，验证它能从 AutoMQ 恢复数据。这套环境仅用于测试。

### 启动 AutoMQ

下载 AutoMQ 提供的 Docker Compose 文件并启动：

```bash
curl -O https://raw.githubusercontent.com/AutoMQ/automq/refs/tags/1.7.5/docker/docker-compose.yaml
docker compose -f docker-compose.yaml up -d
```

这个文件会启动一个 AutoMQ broker 和一个 S3 兼容的对象存储。Broker 的地址是 `server1:9092`，只能在 Docker 网络 `automq_net` 内访问。

等待 broker 可以连接。如果 GreptimeDB 启动时连不上 broker，就会直接退出：

```bash
until docker exec automq-single-server /opt/automq/kafka/bin/kafka-topics.sh \
  --bootstrap-server server1:9092 --list > /dev/null 2>&1; do sleep 2; done
```

### 启动 GreptimeDB

将以下配置保存为 `greptimedb.toml`：

```toml
[wal]
provider = "kafka"
broker_endpoints = ["server1:9092"]
```

在 `automq_net` 网络中启动 GreptimeDB：

```bash
docker run -d --name greptime --network automq_net \
  -p 127.0.0.1:4000-4003:4000-4003 \
  -v "$(pwd)/greptimedb_data:/greptimedb_data" \
  -v "$(pwd)/greptimedb.toml:/etc/greptimedb.toml" \
  greptime/greptimedb:VAR::greptimedbVersion standalone start \
  -c /etc/greptimedb.toml \
  --http-addr 0.0.0.0:4000 \
  --grpc-bind-addr 0.0.0.0:4001 \
  --mysql-addr 0.0.0.0:4002 \
  --postgres-addr 0.0.0.0:4003
```

首次启动时，GreptimeDB 会在 AutoMQ 中创建 64 个 WAL topic，名称为 `greptimedb_wal_topic_0` 到 `greptimedb_wal_topic_63`。这些 topic 就绪之后，GreptimeDB 才开始接受请求。等待它就绪：

```bash
until curl -sf -o /dev/null http://127.0.0.1:4000/health; do sleep 1; done
```

如果一分钟内没有完成，请查看 `docker logs greptime`。

### 验证数据恢复

写入一行数据，在 GreptimeDB 把它 flush 到数据文件之前强制终止进程：

```bash
curl http://127.0.0.1:4000/v1/sql --data-urlencode \
  "sql=CREATE TABLE monitor (host STRING, ts TIMESTAMP TIME INDEX, cpu DOUBLE, PRIMARY KEY(host))"
curl http://127.0.0.1:4000/v1/sql --data-urlencode \
  "sql=INSERT INTO monitor VALUES ('host1', now(), 0.1)"

docker kill greptime
docker start greptime
```

等待 GreptimeDB 重新就绪，然后查询这张表：

```bash
until curl -sf -o /dev/null http://127.0.0.1:4000/health; do sleep 1; done
curl http://127.0.0.1:4000/v1/sql --data-urlencode "sql=SELECT * FROM monitor"
```

结果中包含 `host1` 这一行，它是 GreptimeDB 从 AutoMQ 回放出来的。

也可以打开 GreptimeDB 的 Dashboard（`http://127.0.0.1:4000/dashboard`）执行这条查询：

![GreptimeDB Dashboard 中 SELECT * FROM monitor 的结果包含 host1 这一行](/automq-remote-wal-dashboard.png)

AutoMQ 将 WAL 保存在 `automq-data` bucket 中。如需查看这些对象，请打开对象存储的控制台 `http://127.0.0.1:9001`，用户名和密码都是 `minioadmin`。WAL 对象位于 `CFCD208495D565EF66E7DFF9F98764DA/_kafka_<cluster-id>/0/<epoch>/wal` 目录下：

![对象存储控制台列出 automq-data bucket 中 AutoMQ 的 WAL 对象](/automq-remote-wal-objects.png)

AutoMQ 会定期将 WAL 数据转存为同一 bucket 中的其他对象，因此你看到的对象可能更少。

## 配置集群

开始之前，请先部署一个 AutoMQ 集群，并确保 Metasrv 和 Datanode 节点都能访问它。部署方法请参考 AutoMQ 文档：[在 Kubernetes 上部署集群](https://docs.automq.com/automq/deployment/deploy-multi-nodes-cluster-on-kubernetes)。

:::warning
AutoMQ 只能用于新建的 GreptimeDB 集群。如果要更换已有集群的 WAL 存储，必须[删除整个集群并重新部署](/user-guide/deployments-administration/deploy-on-kubernetes/configure-remote-wal.md#最佳实践)。
:::

### 设置 WAL 配置项

请将下面两份配置中的 `<automq-broker>:9092` 替换为你的 AutoMQ broker 地址。

在 Metasrv 的配置文件中加入：

```toml
[wal]
provider = "kafka"
broker_endpoints = ["<automq-broker>:9092"]
```

在 Datanode 的配置文件中加入：

```toml
[wal]
provider = "kafka"
broker_endpoints = ["<automq-broker>:9092"]
overwrite_entry_start_id = true
```

使用 AutoMQ 时，需要留意两项 Kafka 设置：

- `replication_factor` 保持默认值 `1`。AutoMQ 依靠对象存储保证持久性，即使设置更大的值，创建出的 topic 也只有一个副本。
- 检查 WAL topic 的保留时间。AutoMQ 默认保留 7 天。如需修改，请遵守[保留策略要求](/user-guide/deployments-administration/wal/remote-wal/configuration.md#注意事项与限制)。如果 AutoMQ 在 flush 之前删除了 WAL entry，GreptimeDB 就无法恢复这些数据。

### 建表前检查 topic

Metasrv 首次启动后，在 leader Metasrv 的日志中查找 `Activated topic pool`。Follower 不会打印这条日志。可以调用 [`/admin/leader` 接口](/contributor-guide/metasrv/admin-api.md#leader-http-端点)查询哪个节点是 leader。

如果没有这条日志，请重启 leader。重启后 leader 可能换成另一个 Metasrv，所以请重新查询 leader，再检查它的日志。看到这条日志之后再建表。

:::warning
AutoMQ 新建的 topic 要稍等片刻才能写入。如果 Metasrv 过早停止等待，会打印 `Failed to notify listener: WalProvider`，并在 topic 初始化未完成的情况下继续运行。此时如果 Datanode 崩溃，每个 topic 的第一条写入可能丢失，Metasrv 也不会清理 WAL。`num_topics` 远小于默认值 `64` 时，风险更高。
:::

## 相关文档

- [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md)：全部配置项，包括 SASL 和 TLS。
- [部署启用 Remote WAL 的 GreptimeDB 集群](/user-guide/deployments-administration/deploy-on-kubernetes/configure-remote-wal.md)：完整的 Helm chart 示例。
- [存储选项](/user-guide/deployments-administration/configuration.md#存储选项)：如何把数据文件也存放到对象存储。
- [AutoMQ 的 GreptimeDB 集成指南](https://docs.automq.com/automq/integrations/observability/greptimedb)：如何把 AutoMQ 的监控指标存入 GreptimeDB。
