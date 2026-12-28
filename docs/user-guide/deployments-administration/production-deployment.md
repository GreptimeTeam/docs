---
keywords: [production deployment, high availability, Helm values, object storage, Remote WAL, failure recovery, go-live checklist]
description: Choose a production topology for GreptimeDB, deploy a highly available cluster with a complete Helm values example, and check recovery behavior and go-live items.
---

# Production Deployment

This guide takes a GreptimeDB deployment to production: choose a topology, deploy it with Helm, know what each failure affects, and complete the go-live checklist.

## Choose a topology

GreptimeDB runs the same engine in both topologies, so table schemas, SQL, PromQL, and ingestion protocols stay the same when you move from standalone to a cluster.

| Topology | Use it when | Recovery from a node failure |
| --- | --- | --- |
| Standalone with a persistent volume | One node covers the ingestion and query load, and the service can stop while the Pod or host restarts | The process restarts on a node that can attach the volume and replays the local WAL |
| Cluster with object storage and Remote WAL | The service must stay available when a node or a zone fails, or the load needs more than one node | Metasrv opens the affected Regions on other Datanodes, which read data files from object storage and replay unflushed writes from Kafka |

A cluster separates compute from storage. Data files are in object storage, unflushed writes are in Kafka, and metadata is in etcd, MySQL, or PostgreSQL. Datanodes hold caches and memtables, so you can replace a Datanode or add one without copying data files.

## Deploy standalone

Add the GreptimeDB Helm repository. If you added it before, update it so that the chart versions on this page are available:

```bash
helm repo add greptime https://greptimeteam.github.io/helm-charts/
helm repo update
```

Create the user file and store it in a Secret. The [file format](/user-guide/deployments-administration/authentication/static.md#standalone-mode) is one `user:permission=password` per line.

```bash
kubectl create namespace greptimedb
kubectl -n greptimedb create secret generic greptimedb-users --from-file=passwd
```

Save the following content as `standalone-values.yaml`:

```yaml
image:
  tag: "VAR::greptimedbVersion"

resources:
  requests:
    cpu: "4"
    memory: 16Gi
  limits:
    memory: 16Gi

persistence:
  size: 200Gi
  storageClass: gp3

auth:
  enabled: true
  existingSecretName: greptimedb-users

configToml: |
  mode = 'standalone'
  [wal]
  provider = "raft_engine"
  sync_write = true
```

With `sync_write = true`, GreptimeDB fsyncs each write before acknowledging it, so acknowledged writes survive a sudden node failure. With the default `false`, the WAL is fsynced every 5 seconds: acknowledged writes survive a process crash, and a sudden node failure can lose the writes since the last fsync.

```bash
helm upgrade --install greptimedb greptime/greptimedb-standalone \
  --version 1.3.6 \
  --namespace greptimedb \
  --values standalone-values.yaml
```

To keep data files in object storage, set `objectStorage` in the same file. The WAL and the metadata stay on the persistent volume.

## Deploy a cluster

The following example is a highly available cluster for one region with three zones:

| Component | Replicas | State |
| --- | --- | --- |
| Metasrv | 3, one leader and two standbys | Stored in the metadata database |
| Frontend | 3 | Stateless |
| Datanode | 3 | Data files in object storage, unflushed writes in Kafka, and local cache on a volume |

### Prepare the dependencies

- **Kubernetes** with [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md) installed.
- **Prometheus Operator**, if you keep `prometheusMonitor.enabled: true` in the example. GreptimeDB Operator creates `PodMonitor` resources for it. Without the `PodMonitor` CRD, the cluster stays in the `Error` phase and no Pod is created. Set the value to `false` if you collect metrics in another way.
- **Object storage** in the same region as the cluster. Enable versioning or an equivalent protection on the bucket, because GreptimeDB cannot rebuild data files that are deleted from the bucket.
- **Kafka** with at least three brokers, spread over three zones. See the [permissions and topic settings](/user-guide/deployments-administration/wal/remote-wal/configuration.md#topic-setup-and-kafka-permissions).
- **MySQL or PostgreSQL** with multi-zone failover and automated backups for metadata. For how the backends compare, see [Metadata Storage](/user-guide/deployments-administration/manage-metadata/overview.md).

Choose the WAL before the first deployment. Switching the WAL provider of an existing cluster requires a new cluster.

### Create the Secrets

```bash
kubectl create namespace greptimedb

# Users of the database, one "user:permission=password" per line
kubectl -n greptimedb create secret generic greptimedb-users --from-file=passwd

# Certificate for MySQL and PostgreSQL
kubectl -n greptimedb create secret tls greptimedb-tls --cert=tls.crt --key=tls.key

# Credentials files, one value per file without a trailing newline
kubectl -n greptimedb create secret generic greptimedb-meta-db \
  --from-file=username --from-file=password
kubectl -n greptimedb create secret generic greptimedb-s3 \
  --from-file=access-key-id --from-file=secret-access-key
```

On AWS, you can use [IAM Roles for Service Accounts](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#using-iam-roles-for-service-accounts-irsa-for-s3) and omit the `greptimedb-s3` Secret and `objectStorage.credentials`.

### Write the Helm values

Save the following content as `values.yaml`. Replace the image tag, storage class, bucket, and addresses with your own. The affinity labels contain the release name `mycluster`.

```yaml
image:
  registry: docker.io
  repository: greptime/greptimedb
  tag: "VAR::greptimedbVersion"

auth:
  enabled: true
  existingSecretName: greptimedb-users

meta:
  replicas: 3
  enableRegionFailover: true
  backendStorage:
    mysql:
      host: mysql.example.internal
      port: 3306
      database: greptimedb_meta
      table: greptime_metakv
      credentials:
        existingSecretName: greptimedb-meta-db
  configData: |
    [wal]
    provider = "kafka"
    replication_factor = 3
  podTemplate:
    main:
      resources:
        requests:
          cpu: "1"
          memory: 2Gi
        limits:
          memory: 2Gi
    affinity:
      podAntiAffinity:
        preferredDuringSchedulingIgnoredDuringExecution:
          - weight: 100
            podAffinityTerm:
              topologyKey: topology.kubernetes.io/zone
              labelSelector:
                matchLabels:
                  app.greptime.io/component: mycluster-meta

frontend:
  replicas: 3
  tls:
    secretName: greptimedb-tls
  podTemplate:
    main:
      resources:
        requests:
          cpu: "4"
          memory: 8Gi
        limits:
          memory: 8Gi
    affinity:
      podAntiAffinity:
        preferredDuringSchedulingIgnoredDuringExecution:
          - weight: 100
            podAffinityTerm:
              topologyKey: topology.kubernetes.io/zone
              labelSelector:
                matchLabels:
                  app.greptime.io/component: mycluster-frontend

datanode:
  replicas: 3
  podTemplate:
    main:
      resources:
        requests:
          cpu: "8"
          memory: 32Gi
        limits:
          memory: 32Gi
    affinity:
      podAntiAffinity:
        requiredDuringSchedulingIgnoredDuringExecution:
          - topologyKey: kubernetes.io/hostname
            labelSelector:
              matchLabels:
                app.greptime.io/component: mycluster-datanode
        preferredDuringSchedulingIgnoredDuringExecution:
          - weight: 100
            podAffinityTerm:
              topologyKey: topology.kubernetes.io/zone
              labelSelector:
                matchLabels:
                  app.greptime.io/component: mycluster-datanode
  storage:
    storageClassName: gp3
    storageSize: 50Gi
    storageRetainPolicy: Retain

# Set to true and add replicas if you use Flow
flownode:
  enabled: false

objectStorage:
  credentials:
    existingSecretName: greptimedb-s3
  s3:
    bucket: my-greptimedb-bucket
    region: us-west-2
    root: mycluster
  cache:
    cacheCapacity: 200GiB
    fs:
      name: object-storage-cache
      storageClassName: gp3
      storageSize: 250Gi
      mountPath: /cache

remoteWal:
  enabled: true
  kafka:
    brokerEndpoints:
      - kafka.kafka.svc.cluster.local:9092

prometheusMonitor:
  enabled: true
  interval: 30s
  labels:
    release: prometheus
```

| Setting | What to decide |
| --- | --- |
| `*.podTemplate.main.resources` | Size CPU and memory with [Capacity Plan](/user-guide/deployments-administration/capacity-plan.md). Set the memory limit on every component: GreptimeDB derives its percentage-based memory budgets from it. |
| `datanode.replicas` | Provision enough Datanodes for the remaining ones to serve all Regions while a node or a zone is down. |
| `datanode.storage` | Holds logs and working files. Data files are in object storage. |
| `objectStorage.cache` | Local cache for data files and indexes. Size it for the data that your frequent queries read. |
| `replication_factor` | Copies of each WAL topic in Kafka. `3` keeps the WAL readable after a broker is lost. |
| `enableRegionFailover` | Reopens Regions on other Datanodes after a Datanode failure. It requires shared storage and a [supported WAL](/user-guide/deployments-administration/manage-data/region-failover.md). |

For object storage from other vendors, Kafka SASL and TLS, and PostgreSQL or etcd metadata, see [Common Helm Chart Configurations](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md).

### Install the cluster

Add or update the Helm repository as shown in [Deploy standalone](#deploy-standalone).

Check the rendered resource, and then install the chart. This example uses chart version `1.3.11`.

```bash
helm template mycluster greptime/greptimedb-cluster \
  --version 1.3.11 \
  --namespace greptimedb \
  --values values.yaml

helm upgrade --install mycluster greptime/greptimedb-cluster \
  --version 1.3.11 \
  --namespace greptimedb \
  --values values.yaml
```

Wait until the cluster reports `Running`:

```bash
kubectl -n greptimedb get greptimedbclusters.greptime.io mycluster
```

### Limit voluntary disruptions

Create a PodDisruptionBudget for each component, so that a node drain evicts one Pod of the component at a time:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: mycluster-datanode
  namespace: greptimedb
spec:
  maxUnavailable: 1
  selector:
    matchLabels:
      app.greptime.io/component: mycluster-datanode
```

Use `mycluster-frontend` and `mycluster-meta` for the other two budgets.

## Scale the cluster

Change `replicas` in `values.yaml` and apply it with the same `helm upgrade` command. Frontend is stateless, so it can be scaled in either direction at any time.

**Add Datanodes.** Metasrv considers the new Datanodes when it places the Regions of new tables. Existing Regions stay where they are. To use the new Datanodes for existing tables, [migrate Regions](/user-guide/deployments-administration/manage-data/region-migration.md) to them. If a table has fewer Regions than Datanodes, [split its partitions](/user-guide/deployments-administration/manage-data/repartition.md) first.

**Remove Datanodes.** Kubernetes removes the Pod with the highest number first, and the number in the Pod name is the Datanode ID. For example, `mycluster-datanode-3` is Datanode `3`.

1. [Drain the Datanode](/user-guide/deployments-administration/maintenance/drain-datanode.md) with the highest ID, and check that it has no leader Region.
2. Decrease `datanode.replicas` by one and apply the values.
3. Repeat these steps for each Datanode that you remove.

A drained Datanode stays unschedulable, even if you remove it and add it back later. After you add it back, [restore scheduling](/user-guide/deployments-administration/maintenance/drain-datanode.md#restore-scheduling).

## Choose WAL durability

| WAL | What survives | Condition and setting |
| --- | --- | --- |
| Remote WAL (Kafka) | Acknowledged writes survive the loss of any Datanode and its disk | Set `replication_factor = 3`. Keep the retention of WAL topics longer than the time until data is flushed. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md) |
| Local WAL on a persistent volume | Acknowledged writes survive a process crash and a Pod restart or rescheduling that reattaches the volume | Set `sync_write = true` to cover a sudden node failure. See [Local WAL](/user-guide/deployments-administration/wal/local-wal.md) |

Use Remote WAL for a cluster that must recover from a node or zone failure without waiting for the failed node or its volume.

## Secure access

The example enables authentication and serves TLS to MySQL and PostgreSQL clients. Before you accept connections from outside the Kubernetes cluster, complete these items from [Security](/user-guide/deployments-administration/security.md):

- Terminate HTTPS at a load balancer or an Ingress in front of the Frontend Service.
- Decide whether plaintext connections are allowed. `frontend.tls` accepts both TLS and plaintext connections.
- Restrict the ports that serve cluster-internal traffic with a NetworkPolicy.

## What happens when a component fails

This table describes the cluster from the example. Configure clients to retry with backoff, because requests that reach a failed component return errors until traffic moves to another replica.

In a test of this topology on a three-zone Kubernetes cluster with GreptimeDB v1.3.3 and small tables, stopping one zone interrupted writes for 16 to 37 seconds, depending on the partition. All acknowledged writes were readable after the failover. Failover takes longer when more WAL data has to be replayed.

| Failure | What keeps working and what is kept | What to provide |
| --- | --- | --- |
| Frontend process or Pod | Other Frontends serve requests. A Frontend holds no data | At least two replicas behind a Service or load balancer |
| Datanode process or Pod | Regions on other Datanodes keep serving. Flushed data is in object storage, and unflushed writes are replayed from Kafka. Requests to the affected Regions fail until the Regions are open again | `enableRegionFailover: true`, or wait for the Pod to restart |
| Metasrv leader | Reads and writes continue while a standby becomes the leader | At least two replicas, three for upgrades and zone failures |
| Node | Same as the failure of the Pods on it. A Datanode's local cache is filled again from object storage | Anti-affinity by host, spare capacity on other nodes |
| Zone | The other zones serve all Regions after failover | Kafka, metadata storage, and object storage that remain available with one zone down, and enough Datanodes in the other zones |
| All Metasrv, or the metadata storage | Data files and the WAL are unaffected. Without lease renewal, Regions stop accepting writes when their current leases expire, 10 seconds by default. Queries on tables whose metadata a Frontend has cached can continue until the cache entries expire. Other queries and DDL statements fail until the service is back | Multi-zone metadata database, and an alert on Metasrv heartbeats |
| Metadata lost | Data files and the WAL are kept. The cluster is rebuilt from a metadata snapshot | Scheduled [metadata backups](/user-guide/deployments-administration/manage-metadata/restore-backup.md), and the [cluster recovery procedure](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md) |
| Object storage unavailable | Writes are acknowledged from the WAL and memtables, and queries on cached or unflushed data continue. Queries that read other files fail. Flush runs again when the storage is back. When the write buffer is full, writes stall and are then rejected | An alert on object storage errors and flush failures |
| Object storage data deleted | Unflushed writes remain in Kafka. Deleted data files must be restored from a backup | Bucket versioning, and [data backups](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md) in another location |
| Kafka unavailable | Queries continue, and acknowledged writes are kept. New writes wait and complete when Kafka is back, or time out | Three brokers in three zones. A write that timed out can still be applied, so a retry to an append-only table can add the row twice |
| Kafka WAL data lost | Flushed data is kept in object storage. Unflushed writes are lost | `replication_factor = 3`, and retention longer than the flush interval |

After a failure, Region failover starts only when maintenance mode is off. To estimate how long failover takes and to shorten it, see [The recovery time of Region Failover](/user-guide/deployments-administration/manage-data/region-failover.md#the-recovery-time-of-region-failover). For recovery from the loss of a region or an entire cluster, see [Disaster Recovery](/user-guide/deployments-administration/disaster-recovery/overview.md).

## Go-live checklist

**Capacity**

- [ ] Compute, memory, cache, and storage are sized from your own data. See [Capacity Plan](/user-guide/deployments-administration/capacity-plan.md).
- [ ] Large tables are partitioned. See [Table Sharding](/user-guide/deployments-administration/manage-data/table-sharding.md).
- [ ] Every table or database has a retention period (TTL) that matches the business requirement.

**Availability**

- [ ] Metasrv, Frontend, and Datanode run at least two replicas on different nodes.
- [ ] Kafka topics have three replicas, and their retention covers unflushed data.
- [ ] The metadata database has multi-zone failover.
- [ ] You deleted one Pod of each component and confirmed that reads and writes recover.

**Security**

- [ ] Authentication is enabled, and each application has its own user with the smallest [permission mode](/user-guide/deployments-administration/authentication/static.md#permission-modes) it needs.
- [ ] External traffic uses TLS, and internal ports are reachable only from trusted networks. See [Security](/user-guide/deployments-administration/security.md).

**Backup and recovery**

- [ ] Metadata snapshots run on a schedule and are stored outside the metadata database.
- [ ] Data backups run on a schedule and are stored in another location.
- [ ] You restored both to a separate cluster once and recorded the time it took.

**Observability**

- [ ] Metrics from all components are collected. See [Monitoring](/user-guide/deployments-administration/monitoring/overview.md).
- [ ] The [alert rules](/user-guide/deployments-administration/monitoring/alerts.md) are loaded and reach the on-call engineer.
- [ ] [Slow query logging](/user-guide/deployments-administration/monitoring/slow-query.md) is enabled.

**Operations**

- [ ] The [upgrade procedure](/user-guide/deployments-administration/upgrade-procedure.md) and the rollback conditions are known to the team.
- [ ] The [troubleshooting guide](/user-guide/deployments-administration/troubleshooting.md) is linked from the runbook.
