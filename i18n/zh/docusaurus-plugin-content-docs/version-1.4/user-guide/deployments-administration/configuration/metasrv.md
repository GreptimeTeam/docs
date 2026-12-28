---
keywords: [Metasrv, 元数据存储, etcd, PostgreSQL, MySQL, Region Failover, Kafka WAL, 配置]
description: 仅适用于 Metasrv 的选项，包括元数据存储、Region Failover、Procedure、故障检测和 Remote WAL。
---

# Metasrv 配置

Metasrv 的顶层配置项 `user_provider` 也控制管理接口的访问。默认情况下 `/admin/*` 允许匿名访问，请限制对 HTTP 端口的网络访问。配置 User Provider 后，所有管理请求（包括 `GET /admin/health`）都需要认证和管理权限。静态和文件监听两种 User Provider 允许默认权限、`rw` 和 `wo` 用户访问，拒绝 `ro` 用户。请使用 [HTTP TLS](/user-guide/deployments-administration/configuration/protocols.md#http-tls) 保护凭据。

`datanode.client` 选项用于配置从 Metasrv 到 Datanode 的出站 gRPC 连接。
客户端的消息大小限制独立于 `[grpc]` 服务器的消息大小限制。

```toml
# 工作主目录。
data_home = "./greptimedb_data"
# metasrv 存储后端服务器地址，默认为 etcd 实现。
# 对于 postgres 存储后端，格式为：
# "password=password dbname=postgres user=postgres host=localhost port=5432"
# 对于 mysql 存储后端，格式为：
# "mysql://user:password@ip:port/dbname"
# 对于 etcd 存储后端，格式为：
# "127.0.0.1:2379"
store_addrs = ["127.0.0.1:2379"]
# 如果不为空，metasrv 将使用此键前缀存储所有数据。
store_key_prefix = ""
# metasrv 的存储后端类型。
# 可选项：
# - `etcd_store`（默认值）
# - `memory_store`
# - `postgres_store`
# - `mysql_store`
backend = "etcd_store"
# 在 RDS 中存储元数据的表名。仅在使用 RDS kvbackend 时生效。
# **仅在 backend 为 RDS kvbackend 时使用。**
meta_table_name = "greptime_metakv"
# PostgreSQL 元数据表和选举表使用的 schema。
# 当 PostgreSQL public schema 不可写时（例如 PostgreSQL 15+ 限制 public schema），
# 请设置为一个可写的 schema。GreptimeDB 将使用 `meta_schema_name`.`meta_table_name`。
# **仅在 backend 为 `postgres_store` 时使用。**
meta_schema_name = "greptime_schema"
# 如果 PostgreSQL schema 不存在，是否自动创建。
# **仅在 backend 为 `postgres_store` 时使用。**
auto_create_schema = true
## PostgreSQL 选举的咨询锁 ID。仅在使用 PostgreSQL 作为 kvbackend 时生效。
## 仅当后端为 `postgres_store` 时使用。
meta_election_lock_id = 1
# Datanode 选择器类型。
# - `round_robin`（默认值）
# - `lease_based`
# - `load_based`
selector = "round_robin"
# 是否启用 region failover。
# 该功能仅适用于运行在集群模式下的 GreptimeDB，并且需要满足以下条件：
# - 使用 Remote WAL 或对象存储 WAL（企业版，预览），或使用 Local WAL 且将 `allow_region_failover_on_local_wal` 设置为 `true`
# - 使用共享存储（例如 S3）
enable_region_failover = false
## 设置启动 region 故障检测的延迟时间。
## 该延迟有助于避免在所有 Datanode 尚未完全启动时，Metasrv 过早启动 region 故障检测，从而导致不必要的 region failover。
## 尤其适用于未通过 GreptimeDB Operator 部署的集群，此时可能未正确启用集群维护模式，提前检测可能会引发误判。
region_failure_detector_initialization_delay = "10m"
# 是否允许在本地 WAL 上进行 region failover。
# **此选项不建议设置为 true，
# 因为这可能会在故障转移期间导致数据丢失。**
allow_region_failover_on_local_wal = false

## 从 metasrv 内存中删除节点信息前允许的最大空闲时间。
node_max_idle_time = "24hours"

# 用于计算分布式时间常量的基础心跳间隔。
# 心跳间隔由 metasrv 在握手期间协商，本地节点配置不会覆盖该值。
# heartbeat_interval = "3s"
# 是否启用 GreptimeDB telemetry，默认启用。
# enable_telemetry = true

# kv store backend 的 TLS 配置（适用于 etcd、PostgreSQL 和 MySQL backend）。
# 如果此处和 `store_addrs` 连接字符串中都配置了 TLS，则此处配置会覆盖 `store_addrs` 中的 TLS 设置。
[backend_tls]
mode = "prefer"
cert_path = ""
key_path = ""
ca_cert_path = ""

## 后端客户端选项。
## 目前仅适用于使用 etcd 作为元数据存储时。
[backend_client]
## 后端客户端的保持连接超时时间。
keep_alive_timeout = "3s"
## 后端客户端的保持连接间隔。
keep_alive_interval = "10s"
## 后端客户端的连接超时时间。
connect_timeout = "3s"

## MySQL 元数据后端的连接池选项。
## Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，
## 因此一个 metasrv 最多保持 2 × `max_connections` 个连接。
## 如果 `backend` 不是 `mysql_store`，metasrv 启动会失败。
# [mysql_pool]
## 每个连接池的最大连接数，取值范围为 1 到 65535。
# max_connections = 10
## 每个连接池保持打开的最小连接数。
## 不能超过 `max_connections`。
# min_connections = 0
## 从连接池获取连接的最长等待时间。
## 必须大于 `0s`，设为 `0s` 时 metasrv 启动会失败。
# acquire_timeout = "30s"
## 空闲连接在池中最长保留的时间，超过后关闭。
## 设为 `0s` 则空闲连接一直保留，直到达到 `max_lifetime` 被淘汰。
# idle_timeout = "10m"
## 连接的最长生命周期。连接归还到池中时，若已过期则关闭。
## 设为 `0s` 则连接一直保留，直到 `idle_timeout` 将其关闭。
# max_lifetime = "30m"
## 从连接池取出连接前是否先 ping 该连接。
# test_before_acquire = true

## PostgreSQL 元数据后端的连接池选项。
## Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，
## 因此一个 metasrv 最多保持 2 × `max_size` 个连接。
## 如果 `backend` 不是 `postgres_store`，metasrv 启动会失败。
# [postgres_pool]
## 每个连接池的最大连接数，取值范围为 1 到 65535。
## 默认值为物理 CPU 核数 × 4。
# max_size = 16
## 等待连接池分配可用连接的最长时间。
## `recycle_timeout` 约束取出连接前的检查，`create_timeout` 约束新建连接。
## 设为 `0s` 表示不超时。
# wait_timeout = "0s"
## 创建新连接的最长时间。
## 设为 `0s` 表示不超时。
# create_timeout = "0s"
## 从连接池取出连接前检查连接的最长时间。
## 设为 `0s` 表示不超时。
# recycle_timeout = "0s"

## gRPC 服务器选项。
[grpc]
bind_addr = "127.0.0.1:3002"
server_addr = "127.0.0.1:3002"
runtime_size = 8
## gRPC server 的最大接收消息大小。
max_recv_message_size = "512MB"
## gRPC server 的最大发送消息大小。
max_send_message_size = "512MB"
## 服务器端 HTTP/2 保持连接间隔
http2_keep_alive_interval = "10s"
## 服务器端 HTTP/2 保持连接超时时间。
http2_keep_alive_timeout = "3s"

## HTTP server 选项。
[http]
addr = "127.0.0.1:4000"
timeout = "0s"
body_limit = "64MB"
## 启用专用公共 HTTP API Server（仅提供 /v1 和 /dashboard）。
enable_api_server = false
api_server_addr = "127.0.0.1:4006"

## Procedure 选项
[procedure]

## 最大重试次数
max_retry_times = 12

## 程序的初始重试延迟
retry_delay = "500ms"

## 自动拆分较大的值。
max_metadata_value_size = "1500KiB"

## 最大运行程序数。
## 同一时间可以运行的程序最大数量。
## 如果运行的程序数量超过此限制，程序将被拒绝。
max_running_procedures = 128


# Failure detector 选项
# GreptimeDB 使用 Phi 累积故障检测器算法来检测数据节点故障。
[failure_detector]

## 判定节点故障前可接受的最大 φ 值。
## 较低的值反应更快但会产生更多误报。
threshold = 8.0

## 心跳间隔的最小标准差。
## 防止微小变化导致 φ 值激增。在心跳间隔变化很小时防止过度敏感。
min_std_deviation = "100ms"

## 心跳之间可接受的暂停时长。
## 在 φ 值上升前为学习到的平均间隔提供额外的宽限期，吸收临时网络故障或GC暂停。
acceptable_heartbeat_pause = "10000ms"

## Datanode 选项。
[datanode]

## Datanode 客户端配置。
[datanode.client]

## 操作超时时间
timeout = "10s"

## 连接服务器超时时间。默认为 `1s`，此示例设为 `10s`。
connect_timeout = "10s"

## 接受连接时的 `TCP_NODELAY` 选项，默认为 true。
tcp_nodelay = true

## gRPC 客户端可接收的最大消息大小。
max_recv_message_size = "512MB"

## gRPC 客户端可发送的最大消息大小。
max_send_message_size = "512MB"

[wal]
# 可用的 WAL 提供者：
# - `raft_engine`（默认）：metasrv 没有 raft-engine WAL 配置。
# - `kafka`：在 datanode 中使用 kafka WAL 提供者时，metasrv **必须** 配置 kafka WAL 配置。
# - `experimental_object_store`（仅 GreptimeDB 企业版，预览）：`provider` 和 `prefix` 必须与 datanode 相同。
provider = "raft_engine"

# Kafka WAL 配置。

## Kafka 集群的代理端点。
broker_endpoints = ["127.0.0.1:9092"]

## 自动为 WAL 创建 topics
## 设置为 `true` 则自动为 WAL 创建 topics
## 否则，使用名为 `topic_name_prefix_[0..num_topics)` 的 topics
auto_create_topics = true

## Topic 数量。
num_topics = 64

## Topic selector 类型。
## 可用的 selector 类型：
## - `round_robin`（默认）
selector_type = "round_robin"

## Kafka topic 通过连接 `topic_name_prefix` 和 `topic_id` 构建。
topic_name_prefix = "greptimedb_wal_topic"

## 每个分区的预期副本数。
replication_factor = 1

## 超过此时间创建 topic 的操作将被取消。
create_topic_timeout = "30s"

## kafka 客户端的连接超时时间。
## **仅在 provider 为 `kafka` 时使用。**
connect_timeout = "3s"

## Kafka 请求的总超时时间，覆盖发送请求和等待响应两个阶段。
## **仅在 provider 为 `kafka` 时使用。**
timeout = "5s"
```

| 键                                            | 类型    | 默认值               | 描述                                                                                                                                 |
| --------------------------------------------- | ------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `data_home`                                   | String  | `./greptimedb_data`               | 工作目录。                                                                                                                           |
| `bind_addr`                                   | String  | 未设置 | 已废弃，请改用 `grpc.bind_addr`。设置后会覆盖 `grpc.bind_addr`。 |
| `server_addr`                                 | String  | 未设置 | 已废弃，请改用 `grpc.server_addr`。设置后会覆盖 `grpc.server_addr`。 |
| `store_addrs`                                 | Array   | `["127.0.0.1:2379"]`     | 元数据服务地址，默认值为 `["127.0.0.1:2379"]`。支持配置多个服务地址，格式为 `["ip1:port1","ip2:port2",...]`。默认使用 Etcd 作为元数据后端。<br/>根据你的存储服务器类型配置地址，例如：<br/>- 使用 `127.0.0.1:2379` 连接到 etcd<br/>- 使用 `"password=password dbname=postgres user=postgres host=localhost port=5432"` 连接到 postgres<br/>- 使用 `"mysql://user:password@ip:port/dbname"` 连接到 mysql |
| `selector`                                    | String  | `round_robin`                | Datanode 选择器类型。<br/>- `round_robin`（默认值）<br/>- `lease_based`<br/>- `load_based`<br/>详见 [选择器](/contributor-guide/metasrv/selector.md)。                                      |
| `enable_region_failover`                      | Bool    | `false`                      | 是否启用 region failover。<br/>该功能仅适用于运行在集群模式下的 GreptimeDB，并且需要满足以下条件：<br/>- 使用 Remote WAL 或对象存储 WAL（企业版，预览），或使用 Local WAL 且将 `allow_region_failover_on_local_wal` 设置为 `true`<br/>- 使用共享存储（例如 S3）。   |
| `region_failure_detector_initialization_delay` | String  | `10m`                        | 设置启动 region 故障检测的延迟时间。该延迟有助于避免在所有 Datanode 尚未完全启动时，Metasrv 过早启动 region 故障检测，从而导致不必要的 region failover。尤其适用于未通过 GreptimeDB Operator 部署的集群，此时可能未正确启用集群维护模式，提前检测可能会引发误判。 |
| `allow_region_failover_on_local_wal`          | Bool    | `false` | 是否允许在本地 WAL 上进行 region failover。<br/>**此选项不建议设置为 true，因为这可能会在故障转移期间导致数据丢失。** |
| `node_max_idle_time` | String | `24hours` | 节点注册信息可以被清理前的空闲时长。对 Datanode，取该值与五倍 Datanode 租约时长中的较小值。 |
| `backend_tls`                                 | --      | --                   | kv store 后端的 TLS 配置，适用于 etcd、PostgreSQL 和 MySQL 后端。如果此处和 `store_addrs` 连接字符串中都配置了 TLS，则此处配置会覆盖 `store_addrs` 中的 TLS 设置。 |
| `backend_tls.mode`                            | String  | `prefer`             | kv store 后端的 TLS 模式，可选值为 `disable`、`prefer`、`require`、`verify_ca` 和 `verify_full`。 |
| `backend_tls.cert_path`                       | String  | --                   | 客户端 TLS 证书文件路径。 |
| `backend_tls.key_path`                        | String  | --                   | 客户端 TLS 私钥文件路径。 |
| `backend_tls.ca_cert_path`                    | String  | --                   | 受信任 CA 证书文件路径。 |
| `backend_client`                              | --      | --                   | 后端客户端选项。<br/>目前仅适用于使用 etcd 作为元数据存储时。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `backend_client.keep_alive_timeout`           | String  | `3s`                 | 后端客户端的保持连接超时时间。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `backend_client.keep_alive_interval`          | String  | `10s`                | 后端客户端的保持连接间隔。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `backend_client.connect_timeout`              | String  | `3s`                 | 后端客户端的连接超时时间。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `mysql_pool`                                 | --      | --                 | MySQL 元数据后端的连接池选项。<br/>Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，因此一个 metasrv 最多保持 2 × `max_connections` 个连接。<br/>如果 `backend` 不是 `mysql_store`，metasrv 启动会失败。 |
| `mysql_pool.max_connections`                 | Integer | `10`               | 每个连接池的最大连接数，取值范围为 1 到 65535。 |
| `mysql_pool.min_connections`                 | Integer | `0`                | 每个连接池保持打开的最小连接数。<br/>不能超过 `max_connections`。 |
| `mysql_pool.acquire_timeout`                 | String  | `30s`              | 从连接池获取连接的最长等待时间。<br/>必须大于 `0s`，设为 `0s` 时 metasrv 启动会失败。 |
| `mysql_pool.idle_timeout`                    | String  | `10m`              | 空闲连接在池中最长保留的时间，超过后关闭。<br/>设为 `0s` 则空闲连接一直保留，直到达到 `max_lifetime` 被淘汰。 |
| `mysql_pool.max_lifetime`                    | String  | `30m`              | 连接的最长生命周期。连接归还到池中时，若已过期则关闭。<br/>设为 `0s` 则连接一直保留，直到 `idle_timeout` 将其关闭。 |
| `mysql_pool.test_before_acquire`             | Bool    | `true`             | 从连接池取出连接前是否先 ping 该连接。 |
| `postgres_pool`                              | --      | --                 | PostgreSQL 元数据后端的连接池选项。<br/>Metasrv 会为元数据和 leader 选举各开一个连接池，两个池都使用这里的选项，因此一个 metasrv 最多保持 2 × `max_size` 个连接。<br/>如果 `backend` 不是 `postgres_store`，metasrv 启动会失败。 |
| `postgres_pool.max_size`                     | Integer | 自动                 | 每个连接池的最大连接数，取值范围为 1 到 65535。<br/>默认值为物理 CPU 核数 × 4。 |
| `postgres_pool.wait_timeout`                 | String  | `0s`               | 等待连接池分配可用连接的最长时间。<br/>`recycle_timeout` 约束取出连接前的检查，`create_timeout` 约束新建连接。<br/>设为 `0s` 表示不超时。 |
| `postgres_pool.create_timeout`               | String  | `0s`               | 创建新连接的最长时间。<br/>设为 `0s` 表示不超时。 |
| `postgres_pool.recycle_timeout`              | String  | `0s`               | 从连接池取出连接前检查连接的最长时间。<br/>设为 `0s` 表示不超时。 |
| `grpc`                                        | --      | --                   | gRPC 服务器选项。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `grpc.bind_addr`                              | String  | `127.0.0.1:3002`     | gRPC 服务器的绑定地址。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc.server_addr`                            | String  | 未设置 | frontend 和 datanode 连接到 metasrv 的通信服务器地址。命令行参数 `--grpc-server-addr` 优先级最高，其次是已废弃的 `server_addr`。都未设置时，使用主机第一个网络接口的 IP 地址，端口与 `grpc.bind_addr` 相同。 |
| `grpc.runtime_size`                           | Integer | `8`                  | 服务器工作线程数。 |
| `grpc.max_recv_message_size`                  | String  | `512MB`              | gRPC 服务器的最大接收消息大小。 |
| `grpc.max_send_message_size`                  | String  | `512MB`              | gRPC 服务器的最大发送消息大小。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `grpc.http2_keep_alive_interval`              | String  | `10s`                | 服务器端 HTTP/2 保持连接间隔。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `grpc.http2_keep_alive_timeout`               | String  | `3s`                 | 服务器端 HTTP/2 保持连接超时时间。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `http`                                        | --      | --                   | HTTP 服务器选项。 |
| `http.addr`                                   | String  | `127.0.0.1:4000`     | HTTP 服务器地址。 |
| `http.timeout`                                | String  | `0s`                 | HTTP 请求超时时间。设为 `0s` 可禁用超时。 |
| `http.body_limit`                             | String  | `64MB`               | HTTP 最大 body 大小。 |
| `http.enable_api_server`                      | Bool    | `false`              | 是否启动专用公共 HTTP API Server。启用后，会在 `api_server_addr` 地址启动一个独立 Server，仅提供 `/v1` API 和 `/dashboard`。主 HTTP Server 保留用于内部使用。 |
| `http.api_server_addr`                        | String  | `127.0.0.1:4006`     | 专用公共 HTTP API Server 的绑定地址。仅在 `enable_api_server` 为 `true` 时生效。 |
| `backend`                                     | String  | `etcd_store`           | 元数据存储类型。<br/>- `etcd_store` (默认)<br/>- `memory_store` (纯内存存储 - 仅用于测试)<br/>- `postgres_store`<br/>- `mysql_store` |
| `meta_table_name` | String | `greptime_metakv` | 使用 RDS 存储元数据时的表名。**仅在 backend 为 RDS kvbackend 时有效。** |
| `meta_schema_name` | String | -- | 可选的 PostgreSQL schema，用于元数据表和选举表名称限定。当 PostgreSQL public schema 不可写入时（例如 PostgreSQL 15+ 限制 public schema），可设置此参数为可写入的 schema。GreptimeDB 将使用 `meta_schema_name.meta_table_name`。<br/>**仅在 backend 为 postgres_store 时有效。** |
| `auto_create_schema` | Bool | `true` | 如果 PostgreSQL schema 不存在则自动创建。启用后，系统会在创建元数据表之前执行 `CREATE SCHEMA IF NOT EXISTS <schema_name>`。这在生产环境中可能受限于手动创建 schema 的情况下非常有用。注意：PostgreSQL 用户必须具有 CREATE SCHEMA 权限才能使此功能生效。<br/>**仅在 backend 为 postgres_store 时有效。** |
| `meta_election_lock_id` | Integer | `1` | 用于领导选举的 PostgreSQL 咨询锁 id。**仅在 backend 为  postgres_store 时有效。** |
| `procedure`                                   | --      | --                   |                                                                                                                                      |
| `procedure.max_retry_times`                   | 整数    | `12`                 | Procedure 的最大重试次数。                                                                                                           |
| `procedure.retry_delay`                       | 字符串  | `500ms`              | Procedure 初始重试延迟，延迟会指数增长。 |
| `procedure.max_metadata_value_size`           | String  | `1500KiB`            | 单个 Procedure 元数据值被拆分为多个后端条目前允许的最大大小。                                                                                             |
| `procedure.max_running_procedures`            | Integer | `128`                  | 同一时间可以运行的程序最大数量。如果运行的程序数量超过此限制，程序将被拒绝。 |
| `failure_detector`                            | --      | --                   | 故障检测选项。                                                                                                                       |
| `failure_detector.threshold`                  | 浮点数  | `8.0`                | 判定节点故障前可接受的最大 φ 值。<br/>较低的值反应更快但会产生更多误报。                                                            |
| `failure_detector.min_std_deviation`          | 字符串  | `100ms`              | 心跳间隔的最小标准差。<br/>防止微小变化导致 φ 值激增。在心跳间隔变化很小时防止过度敏感。                                            |
| `failure_detector.acceptable_heartbeat_pause` | 字符串  | `10000ms`            | 心跳之间可接受的暂停时长。<br/>在 φ 值上升前为学习到的平均间隔提供额外的宽限期，吸收临时网络故障或GC暂停。                       |
| `datanode`                                    | --      | --                   |                                                                                                                                      |
| `datanode.client`                             | --      | --                   | Datanode 客户端选项。                                                                                                                |
| `datanode.client.timeout`                     | 字符串  | `10s`                | 操作超时。                                                                                                                           |
| `datanode.client.connect_timeout`             | 字符串  | `1s`                 | 连接服务器超时。                                                                                                                     |
| `datanode.client.tcp_nodelay`                 | 布尔值  | `true`               | 接受连接的 `TCP_NODELAY` 选项。                                                                                                      |
| `datanode.client.max_recv_message_size`       | 字符串  | `512MB`              | gRPC 客户端可接收的最大消息大小。                                                                                                    |
| `datanode.client.max_send_message_size`       | 字符串  | `512MB`              | gRPC 客户端可发送的最大消息大小。                                                                                                    |
| wal                                           | --      | --                   | --                                                                                                                                   |
| wal.provider                                  | String  | `raft_engine` | --                                                                                                                                   |
| wal.broker_endpoints                          | Array   | --                   | Kafka 集群的端点                                                                                                                     |
| `wal.auto_create_topics`                      | Bool    | `true`               | 自动为 WAL 创建 topics <br/>设置为 `true` 则自动为 WAL 创建 topics <br/>否则，使用名为 `topic_name_prefix_[0..num_topics)` 的 topics |
| `wal.auto_prune_interval`                     | String  | `30m`                | 定期自动裁剪远程 WAL 的时间间隔 <br/>设置为 `0s` 表示禁止自动裁剪 |
| `wal.auto_prune_logical_delete`               | Bool    | `false`              | 自动 WAL 裁剪是否只更新元数据而不调用 Kafka `DeleteRecords`。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-配置)。 |
| `wal.flush_trigger_size`                      | String  | `512MB`              | region 的 WAL 估算大小超过该值时，metasrv 触发该 region 的 flush。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-配置)。 |
| `wal.checkpoint_trigger_size`                 | String  | `128MB`              | region 的 WAL 估算大小超过该值时，metasrv 触发该 region 的 checkpoint。参见 [Remote WAL 配置](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-配置)。 |
| `wal.auto_prune_parallelism`                  | Integer | `10` | 自动 WAL 裁剪的最大并行任务限制，其中每个任务负责一个 kafka topic 的 WAL 裁剪 |
| `wal.num_topics`                              | Integer | `64`                 | Topic 数量                                                                                                                           |
| wal.selector_type                             | String  | `round_robin` | topic selector 类型 <br/>可用 selector 类型：<br/>- round_robin（默认）                                                              |
| wal.topic_name_prefix                         | String  | `greptimedb_wal_topic` | 一个 Kafka topic 是通过连接 topic_name_prefix 和 topic_id 构建的                                                                     |
| wal.replication_factor                        | Integer | `1` | 每个分区的副本数                                                                                                                     |
| wal.create_topic_timeout                      | String  | `30s` | 超过该时间后，topic 创建操作将被取消                                                                                                 |
| `wal.connect_timeout`                         | String  | `3s`                 | kafka 客户端的连接超时时间。<br/>**仅在 provider 为 `kafka` 时使用。**                                                               |
| `wal.timeout`                                 | String  | `5s`                 | Kafka 请求的总超时时间，覆盖发送请求和等待响应两个阶段。<br/>**仅在 provider 为 `kafka` 时使用。**                                       |
| `wal.sasl`                                    | String  | --                   | Kafka 客户端 SASL 配置                                                                                                               |
| `wal.sasl.type`                               | String  | --                   | SASL 机制，可选值：`PLAIN`, `SCRAM-SHA-256`, `SCRAM-SHA-512`                                                                         |
| `wal.sasl.username`                           | String  | --                   | SASL 鉴权用户名                                                                                                                      |
| `wal.sasl.password`                           | String  | --                   | SASL 鉴权密码                                                                                                                        |
| `wal.tls`                                     | String  | --                   | Kafka 客户端 TLS 配置                                                                                                                |
| `wal.tls.server_ca_cert_path`                 | String  | --                   | 服务器 CA 证书地址                                                                                                                   |
| `wal.tls.client_cert_path`                    | String  | --                   | 客户端证书地址（用于启用 mTLS）                                                                                                      |
| `wal.tls.client_key_path`                     | String  | --                   | 客户端密钥地址（用于启用 mTLS）                                                                                                      |
