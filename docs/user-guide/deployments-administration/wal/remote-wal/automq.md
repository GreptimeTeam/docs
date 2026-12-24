---
keywords: [AutoMQ, Kafka, Remote WAL, object storage, S3, GreptimeDB]
description: How to use AutoMQ, a Kafka-compatible streaming platform on object storage, as the Remote WAL of GreptimeDB. Try it locally with Docker, then configure a cluster.
---

# Use AutoMQ as Remote WAL

[AutoMQ](https://www.automq.com) is a Kafka-compatible streaming platform that stores its data in object storage such as S3. GreptimeDB connects to AutoMQ through the standard `kafka` WAL provider, so you do not need any AutoMQ-specific options.

GreptimeDB acknowledges a write only after AutoMQ has persisted it. Open-source AutoMQ persists writes to object storage, which takes [hundreds of milliseconds](https://docs.automq.com/automq/architecture/s3stream-shared-streaming-storage/wal-storage). Send rows in batches, not one at a time.

The following diagram shows how GreptimeDB writes the WAL to AutoMQ and replays it after a crash:

![GreptimeDB appends each write to AutoMQ over the Kafka protocol before it acknowledges the write. AutoMQ persists the WAL in object storage. GreptimeDB flushes rows to data files on local disk or in object storage, and replays the WAL from AutoMQ after a crash.](/automq-remote-wal.svg)

## Try it locally

In this section, you run AutoMQ and a standalone GreptimeDB with Docker. You then kill GreptimeDB and check that it recovers a row from AutoMQ. This setup is for testing only.

### Start AutoMQ

Download the Docker Compose file from AutoMQ and start it:

```bash
curl -O https://raw.githubusercontent.com/AutoMQ/automq/refs/tags/1.7.5/docker/docker-compose.yaml
docker compose -f docker-compose.yaml up -d
```

The file starts one AutoMQ broker and an S3-compatible object store. The broker address is `server1:9092`. You can reach this address only from the `automq_net` Docker network.

Wait until the broker accepts connections. GreptimeDB exits if it cannot connect to the broker when it starts:

```bash
until docker exec automq-single-server /opt/automq/kafka/bin/kafka-topics.sh \
  --bootstrap-server server1:9092 --list > /dev/null 2>&1; do sleep 2; done
```

### Start GreptimeDB

Save the following configuration as `greptimedb.toml`:

```toml
[wal]
provider = "kafka"
broker_endpoints = ["server1:9092"]
```

Start GreptimeDB in the `automq_net` network:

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

On the first start, GreptimeDB creates 64 WAL topics in AutoMQ. Their names are `greptimedb_wal_topic_0` to `greptimedb_wal_topic_63`. GreptimeDB accepts requests only after the topics are ready. Wait until it does:

```bash
until curl -sf -o /dev/null http://127.0.0.1:4000/health; do sleep 1; done
```

If the command does not finish within a minute, check `docker logs greptime`.

### Check recovery

Write one row, then kill GreptimeDB before it flushes the row to a data file:

```bash
curl http://127.0.0.1:4000/v1/sql --data-urlencode \
  "sql=CREATE TABLE monitor (host STRING, ts TIMESTAMP TIME INDEX, cpu DOUBLE, PRIMARY KEY(host))"
curl http://127.0.0.1:4000/v1/sql --data-urlencode \
  "sql=INSERT INTO monitor VALUES ('host1', now(), 0.1)"

docker kill greptime
docker start greptime
```

Wait until GreptimeDB is ready again, then query the table:

```bash
until curl -sf -o /dev/null http://127.0.0.1:4000/health; do sleep 1; done
curl http://127.0.0.1:4000/v1/sql --data-urlencode "sql=SELECT * FROM monitor"
```

The result contains the `host1` row. GreptimeDB replayed it from AutoMQ.

You can also run the query in the GreptimeDB dashboard at `http://127.0.0.1:4000/dashboard`:

![The GreptimeDB dashboard shows the host1 row in the result of SELECT * FROM monitor](/automq-remote-wal-dashboard.png)

AutoMQ keeps the WAL in the `automq-data` bucket. To see the objects, open the object store console at `http://127.0.0.1:9001` and log in with `minioadmin` as both the username and the password. The WAL objects are under `CFCD208495D565EF66E7DFF9F98764DA/_kafka_<cluster-id>/0/<epoch>/wal`:

![The object store console lists the WAL objects of AutoMQ in the automq-data bucket](/automq-remote-wal-objects.png)

AutoMQ regularly moves WAL data to other objects in the same bucket, so your list can be shorter.

## Configure a cluster

Before you start, deploy an AutoMQ cluster that the Metasrv and Datanode nodes can reach. See the AutoMQ guide to [deploy a cluster on Kubernetes](https://docs.automq.com/automq/deployment/deploy-multi-nodes-cluster-on-kubernetes).

:::warning
Use AutoMQ only for a new GreptimeDB cluster. To change the WAL storage of an existing cluster, you must [delete the cluster and deploy it again](/user-guide/deployments-administration/deploy-on-kubernetes/configure-remote-wal.md#best-practices).
:::

### Set the WAL options

Replace `<automq-broker>:9092` with the address of your AutoMQ broker in both files.

Add the following section to the Metasrv configuration:

```toml
[wal]
provider = "kafka"
broker_endpoints = ["<automq-broker>:9092"]
```

Add the following section to the Datanode configuration:

```toml
[wal]
provider = "kafka"
broker_endpoints = ["<automq-broker>:9092"]
overwrite_entry_start_id = true
```

Two Kafka settings need attention with AutoMQ:

- Keep `replication_factor` at its default of `1`. AutoMQ relies on object storage for durability, and it creates every topic with one replica even if you set a higher value.
- Check the retention period of the WAL topics. The AutoMQ default is 7 days. If you change it, follow the [retention requirements](/user-guide/deployments-administration/wal/remote-wal/configuration.md#required-settings-and-limitations). GreptimeDB cannot recover a WAL entry that AutoMQ deletes before the flush.

### Check the topics before you create tables

After Metasrv starts for the first time, search the log of the leader Metasrv for `Activated topic pool`. Followers do not log this message. To find the leader, call the [`/admin/leader` endpoint](/contributor-guide/metasrv/admin-api.md#leader-http-endpoint).

If the message is missing, restart the leader. Another Metasrv can then become the leader, so find the leader again before you check the log. Create tables only after the message appears.

:::warning
A new AutoMQ topic can take a moment to accept writes. If Metasrv stops waiting too early, it logs `Failed to notify listener: WalProvider` and keeps running with incomplete topics. A Datanode crash can then lose the first write to each topic, and Metasrv does not prune the WAL. The risk is higher when `num_topics` is much smaller than the default of `64`.
:::

## See also

- [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md) lists all the options, including SASL and TLS.
- [Deploy a GreptimeDB cluster with Remote WAL](/user-guide/deployments-administration/deploy-on-kubernetes/configure-remote-wal.md) shows a complete Helm chart example.
- [Storage options](/user-guide/deployments-administration/configuration.md#storage-options) describes how to store the data files in object storage too.
- [AutoMQ's GreptimeDB integration guide](https://docs.automq.com/automq/integrations/observability/greptimedb) explains how to store AutoMQ metrics in GreptimeDB.
