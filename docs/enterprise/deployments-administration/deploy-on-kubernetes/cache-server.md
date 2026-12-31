---
keywords: [GreptimeDB Enterprise, Kubernetes, cache server, remote cache, object storage, Helm]
description: Deploy Enterprise Cache Servers on Kubernetes, enable remote cache clients on Datanodes or Frontends, and verify cache usage.
---

# Deploy Cache Server on Kubernetes

Cache Server is an optional GreptimeDB Enterprise component that caches immutable objects read from object storage. Datanodes and Frontends use the remote cache client plugin (`experimental_remote_cache`) to discover Cache Servers through Metasrv and read cached data from the same availability zone.

Object storage remains the authoritative data store. If a Cache Server is unavailable or a cache miss occurs, clients fall back to object storage.

Cache Server is disabled by default. Enabling it requires:

- A GreptimeDB Enterprise image containing the `cache-server` subcommand.
- Shared object storage configured in `objectStorage`.
- A Helm release using the `greptimedb-cluster` chart.

This page uses the same cluster and namespace as the [Enterprise installation guide](./installation.md). Replace the release name, namespace, image tag, bucket, and availability zone with your own values.

## Configure Cache Server

Enable `cacheServer` in the cluster Helm values. The `availabilityZone` must match the value configured on remote cache clients.

```yaml
cacheServer:
  enabled: true
  replicas: 2
  availabilityZone: az-a
  weight: 1
  heartbeatInterval: 5s

  storage:
    fs:
      name: data
      storageSize: 64Gi
      storageClassName: null
      storageRetainPolicy: Retain
      mountPath: /data/greptimedb
      useEmptyDir: false

  limits:
    capacity: 50GiB
    indexCapacity: 20GiB
    maxStaging: 20GiB
    maxObject: 6GiB
    maxConcurrentReaders: 64
    maxConcurrentWriters: 64
    maxConcurrentFills: 4
    writeIdleTimeout: 30s
    readIdleTimeout: 30s

  podTemplate:
    main:
      image: greptime/greptimedb-enterprise:<tag>
```

`limits` uses binary byte-size units (`K`/`KB`/`KiB`, `M`/`MB`/`MiB`, `G`/`GB`/`GiB`, and so on). Keep these constraints satisfied:

```text
index_capacity + max_staging <= capacity
max_object <= min(index_capacity, max_staging)
```

The `capacity` should fit within the Cache Server PVC size. `readIdleTimeout` controls how long an origin object storage request or stream can wait for progress, and `maxConcurrentFills` limits background fills.

The `objectStorage` section must be configured for the cluster. For example:

```yaml
objectStorage:
  s3:
    bucket: greptimedb-bucket
    region: ap-southeast-1
    root: greptimedb-data
    endpoint: http://minio.minio:9000
```

Cache Server also receives the cluster object storage settings through its generated `[object_store]` configuration.

## Enable remote cache clients

### Datanode

When `cacheServer` is enabled, Datanode remote cache clients are enabled by default. Set `availabilityZone` to the same value as `cacheServer.availabilityZone` so the client can discover Cache Servers in that zone.

```yaml
datanode:
  replicas: 2
  remoteCache:
    enable: true
    availabilityZone: az-a
    readThrough: false
    refreshInterval: 5s
    maxStaleness: 60s
    neighborhoodSize: 3
    batchSize: 32
    connectTimeout: 20ms
    requestTimeout: 200ms
```

- `enable`: defaults to `true` when `cacheServer` is configured and enabled. Set `false` to opt out.
- `availabilityZone`: must match `cacheServer.availabilityZone`; an empty zone only matches Cache Servers registered with an empty zone.
- `readThrough`: optional and only effective on Datanodes. When enabled, Cache Servers can fetch missing ranges from object storage and populate the cache in the background. Ensure the Cache Server object storage configuration matches the cluster object storage.
- `refreshInterval` / `maxStaleness`: how often to refresh the Cache Server list from Metasrv and how long an old list remains usable. `maxStaleness` must be greater than `refreshInterval`.
- `neighborhoodSize`: number of candidate Cache Servers considered per routing key.
- `batchSize`: maximum number of slices per `GetItems` request, in the range 1 to 64.
- `connectTimeout` / `requestTimeout`: connection and per-request/stream-progress timeouts.

To disable the default client, set:

```yaml
datanode:
  remoteCache:
    enable: false
```

### Frontend

Frontend remote cache is disabled by default. Enable it explicitly when direct Frontend ingestion should also populate the shared cache:

```yaml
frontend:
  replicas: 1
  remoteCache:
    enable: true
    availabilityZone: az-a
    refreshInterval: 5s
    maxStaleness: 60s
    neighborhoodSize: 3
    batchSize: 32
    connectTimeout: 20ms
    requestTimeout: 200ms
```

`readThrough` is only applicable to Datanode query reads and is not exposed for Frontend.

You can also configure the `experimental_remote_cache` plugin manually through `datanode.configData` / `frontend.configData`; explicit user plugin configuration takes precedence over operator-generated settings.

## Apply the configuration

Upgrade the Helm release:

```shell
helm repo add greptime https://greptimeteam.github.io/helm-charts/
helm repo update greptime
helm upgrade --install greptimedb \
  --create-namespace \
  greptime/greptimedb-cluster \
  -n greptimedb --values greptimedb-cluster-values.yaml
```

Check the Cache Server status and pods:

```shell
kubectl -n greptimedb get greptimedbcluster greptimedb \
  -o jsonpath='{.status.cacheServer}{"\n"}'
kubectl -n greptimedb get pods \
  -l app.greptime.io/component=greptimedb-cache-server
```

Verify the HTTP health endpoint and cache metrics:

```shell
kubectl -n greptimedb port-forward svc/greptimedb-cache-server 4000:4000
curl -fsS http://127.0.0.1:4000/health
curl -fsS http://127.0.0.1:4000/metrics | grep '^greptime_cache_server_'
```

## Storage and lifecycle

- Cache Server writes local cache data to the PVC mounted at `cacheServer.storage.fs.mountPath`. The default mount path is `/data/greptimedb`.
- `storageRetainPolicy` controls PVC cleanup when the cluster is deleted: `Retain` (default) keeps the PVC, while `Delete` removes it.
- Setting `cacheServer.enabled: false` removes the Cache Server StatefulSet, Service, ConfigMap, and PodMonitor. Retained PVCs must be removed manually.
- Cache Server does not store authoritative data. Region migration and datanode drain behavior are unchanged when a Cache Server is enabled.

For Cache Server deployment with remote compactors, see [Deploy Compactors on Kubernetes](./remote-compaction.md). For general Enterprise monitoring configuration, see [Monitoring](../monitoring/overview.md).
