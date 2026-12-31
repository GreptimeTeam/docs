---
keywords: [GreptimeDB 企业版, Kubernetes, Cache Server, 远程缓存, 对象存储, Helm]
description: 在 Kubernetes 上部署企业版 Cache Server，在 Datanode 或 Frontend 上开启远程缓存客户端，并验证缓存使用情况。
---

# 在 Kubernetes 上部署 Cache Server

Cache Server 是 GreptimeDB 企业版提供的可选组件，用于缓存从对象存储读取的不可变对象。Datanode 和 Frontend 通过远程缓存客户端插件（`experimental_remote_cache`）从 Metasrv 发现 Cache Server，并读取同一可用区的缓存数据。

对象存储仍然是数据的权威存储。Cache Server 不可用或缓存未命中时，客户端会回退到对象存储。

Cache Server 默认关闭。启用前需要满足：

- 使用包含 `cache-server` 子命令的 GreptimeDB 企业版镜像；
- 在 `objectStorage` 中配置共享对象存储；
- 使用 `greptimedb-cluster` Helm chart 部署集群。

本文沿用[企业版安装指南](./installation.md)中的集群和命名空间示例。请将 release 名称、命名空间、镜像 tag、对象存储 bucket 和可用区替换为实际值。

## 配置 Cache Server

在集群 Helm values 中启用 `cacheServer`。`availabilityZone` 必须与远程缓存客户端的配置一致。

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

`limits` 使用二进制字节单位（`K`/`KB`/`KiB`、`M`/`MB`/`MiB`、`G`/`GB`/`GiB` 等）。需要满足以下约束：

```text
index_capacity + max_staging <= capacity
max_object <= min(index_capacity, max_staging)
```

`capacity` 应小于 Cache Server PVC 的容量。`readIdleTimeout` 控制回源对象存储请求或流等待进展的最长时间，`maxConcurrentFills` 限制后台回填的最大并发数。

集群必须配置 `objectStorage`，例如：

```yaml
objectStorage:
  s3:
    bucket: greptimedb-bucket
    region: ap-southeast-1
    root: greptimedb-data
    endpoint: http://minio.minio:9000
```

Cache Server 也会通过自动生成的 `[object_store]` 配置获得集群的对象存储设置。

## 开启远程缓存客户端

### Datanode

启用 `cacheServer` 后，Datanode 的远程缓存客户端默认开启。请将 `availabilityZone` 设置为与 `cacheServer.availabilityZone` 相同的值，否则客户端无法发现该可用区的 Cache Server。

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

- `enable`：配置并启用了 `cacheServer` 时默认为 `true`，设置为 `false` 可关闭。
- `availabilityZone`：必须与 `cacheServer.availabilityZone` 一致；空字符串只匹配空可用区的 Cache Server。
- `readThrough`：可选，仅对 Datanode 查询生效。开启后 Cache Server 可以按区间回源对象存储并在后台填充缓存，需要保证 Cache Server 的对象存储配置与集群一致。
- `refreshInterval` / `maxStaleness`：从 Metasrv 刷新 Cache Server 列表的间隔以及刷新失败后旧列表的最长可用时间，`maxStaleness` 必须大于 `refreshInterval`。
- `neighborhoodSize`：每个路由键最多考虑的候选 Cache Server 数量。
- `batchSize`：单次 `GetItems` 请求的最大切片数，范围为 1 到 64。
- `connectTimeout` / `requestTimeout`：建立连接以及单次请求或流式进展等待的超时时间。

如需关闭默认客户端：

```yaml
datanode:
  remoteCache:
    enable: false
```

### Frontend

Frontend 的远程缓存默认关闭。如果希望 Frontend 直接写入数据时也填充共享缓存，可以显式开启：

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

`readThrough` 仅用于 Datanode 查询读取，Frontend 不支持该字段。

也可以通过 `datanode.configData` / `frontend.configData` 手动配置 `experimental_remote_cache` 插件；用户手动配置的插件优先级高于 operator 生成的配置。

## 应用配置

升级 Helm release：

```shell
helm repo add greptime https://greptimeteam.github.io/helm-charts/
helm repo update greptime
helm upgrade --install greptimedb \
  --create-namespace \
  greptime/greptimedb-cluster \
  -n greptimedb --values greptimedb-cluster-values.yaml
```

查看 Cache Server 状态和 Pod：

```shell
kubectl -n greptimedb get greptimedbcluster greptimedb \
  -o jsonpath='{.status.cacheServer}{"\n"}'
kubectl -n greptimedb get pods \
  -l app.greptime.io/component=greptimedb-cache-server
```

验证健康检查和缓存指标：

```shell
kubectl -n greptimedb port-forward svc/greptimedb-cache-server 4000:4000
curl -fsS http://127.0.0.1:4000/health
curl -fsS http://127.0.0.1:4000/metrics | grep '^greptime_cache_server_'
```

## 存储与生命周期

- Cache Server 将本地缓存数据写入挂载在 `cacheServer.storage.fs.mountPath` 的 PVC，默认挂载路径为 `/data/greptimedb`。
- `storageRetainPolicy` 控制集群删除时的 PVC 清理策略：`Retain`（默认）保留 PVC，`Delete` 删除 PVC。
- 设置 `cacheServer.enabled: false` 会删除 Cache Server 的 StatefulSet、Service、ConfigMap 和 PodMonitor；保留的 PVC 需要手动清理。
- Cache Server 不保存权威数据，启用 Cache Server 不会改变 Region 迁移和 Datanode drain 行为。

与远程 Compactor 配合部署时，参见[在 Kubernetes 上部署 Compactor](./remote-compaction.md)。企业版通用监控配置参见[监控](../monitoring/overview.md)。
