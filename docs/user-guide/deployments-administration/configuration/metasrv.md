---
keywords: [Metasrv, metadata store, etcd, PostgreSQL, MySQL, region failover, Kafka WAL, configuration]
description: Options that apply only to Metasrv, including the metadata store, region failover, procedures, failure detection, and remote WAL.
---

# Metasrv Configuration

The top-level `user_provider` controls access to the Metasrv admin API. By default `/admin/*` allows anonymous access. Restrict access to the HTTP listener. If a provider is configured, all admin requests, including `GET /admin/health`, require authentication and admin permission. The static and watched-file providers allow users with default, `rw` or `wo` permissions and deny `ro`. Use [HTTP TLS](/user-guide/deployments-administration/configuration/protocols.md#http-tls) to protect credentials.

The `datanode.client` options configure outbound gRPC connections from Metasrv to Datanodes.
The client message size limits are independent of the `[grpc]` server message size limits.

```toml
# The working home directory.
data_home = "./greptimedb_data"
# Store server address default to etcd store.
# For postgres store, the format is:
# "password=password dbname=postgres user=postgres host=localhost port=5432"
# For mysql store, the format is:
# "mysql://user:password@ip:port/dbname"
# For etcd store, the format is:
# "127.0.0.1:2379"
store_addrs = ["127.0.0.1:2379"]
# If it's not empty, the metasrv will store all data with this key prefix.
store_key_prefix = ""
# The datastore for meta server.
# Available values:
# - `etcd_store` (default value)
# - `memory_store`
# - `postgres_store`
# - `mysql_store`
backend = "etcd_store"
# Table name in RDS to store metadata. Effect when using a RDS kvbackend.
# **Only used when backend is RDS kvbackend.**
meta_table_name = "greptime_metakv"
# Optional PostgreSQL schema for metadata table and election table name qualification.
# When PostgreSQL public schema is not writable (e.g., PostgreSQL 15+ with restricted public),
# set this to a writable schema. GreptimeDB will use `meta_schema_name`.`meta_table_name`.
# **Only used when backend is `postgres_store`.**
meta_schema_name = "greptime_schema"
# Automatically create PostgreSQL schema if it doesn't exist.
# **Only used when backend is `postgres_store`.**
auto_create_schema = true
# Advisory lock id in PostgreSQL for election. Effect when using PostgreSQL as kvbackend
# Only used when backend is `postgres_store`.
meta_election_lock_id = 1
# Datanode selector type.
# - `round_robin` (default value)
# - `lease_based`
# - `load_based`
selector = "round_robin"
# Whether to enable region failover.
# This feature is only available on GreptimeDB running on cluster mode and:
# - Using Remote WAL, the object store WAL (Enterprise, preview), or Local WAL with `allow_region_failover_on_local_wal` set to `true`
# - Using shared storage (e.g., S3)
enable_region_failover = false
## The delay before starting region failure detection.
## This delay helps prevent Metasrv from triggering unnecessary region failovers before all Datanodes are fully started.
## Especially useful when the cluster is not deployed with GreptimeDB Operator and maintenance mode is not enabled.
region_failure_detector_initialization_delay = "10m"
# Whether to allow region failover on local WAL.
# **This option is not recommended to be set to true,
# because it may lead to data loss during failover.**
allow_region_failover_on_local_wal = false

## Max allowed idle time before removing node info from metasrv memory.
node_max_idle_time = "24hours"

# Base heartbeat interval for calculating distributed time constants.
# Heartbeat intervals are negotiated from metasrv during handshake; local node configs do not override this.
# heartbeat_interval = "3s"
# Whether to enable GreptimeDB telemetry. Enabled by default.
# enable_telemetry = true

# TLS configuration for kv store backend (applicable for etcd, PostgreSQL, and MySQL backends).
# If TLS is configured here and in `store_addrs`, this section overrides `store_addrs` TLS settings.
[backend_tls]
mode = "prefer"
cert_path = ""
key_path = ""
ca_cert_path = ""

## The backend client options.
## Currently, only applicable when using etcd as the metadata store.
[backend_client]
## The keep alive timeout for backend client.
keep_alive_timeout = "3s"
## The keep alive interval for backend client.
keep_alive_interval = "10s"
## The connect timeout for backend client.
connect_timeout = "3s"

## Connection pool options for the MySQL metadata backend.
## Metasrv opens one pool for metadata and one for leader election, and both use these options,
## so Metasrv holds up to twice `max_connections`.
## If `backend` is not `mysql_store`, Metasrv fails to start.
# [mysql_pool]
## The maximum number of connections in each pool. Must be between 1 and 65535.
# max_connections = 10
## The minimum number of connections each pool keeps open.
## It must not exceed `max_connections`.
# min_connections = 0
## The maximum time to wait for a connection from the pool.
## Must be greater than `0s`; Metasrv fails to start when it is `0s`.
# acquire_timeout = "30s"
## The maximum time an idle connection stays in the pool before it is closed.
## Set to `0s` to keep idle connections until `max_lifetime` retires them.
# idle_timeout = "10m"
## The maximum lifetime of a connection. An expired connection is closed when it returns to the pool.
## Set to `0s` to keep connections until `idle_timeout` closes them.
# max_lifetime = "30m"
## Whether to ping a connection before the pool hands it out.
# test_before_acquire = true

## Connection pool options for the PostgreSQL metadata backend.
## Metasrv opens one pool for metadata and one for leader election, and both use these options,
## so Metasrv holds up to twice `max_size`.
## If `backend` is not `postgres_store`, Metasrv fails to start.
# [postgres_pool]
## The maximum number of connections in each pool. Must be between 1 and 65535.
## Defaults to the number of physical CPU cores × 4.
# max_size = 16
## The maximum time to wait for a connection to become available.
## `recycle_timeout` bounds checking a connection before the pool hands it out, and `create_timeout` bounds creating a new one.
## Set to `0s` for no timeout.
# wait_timeout = "0s"
## The maximum time to create a new connection.
## Set to `0s` for no timeout.
# create_timeout = "0s"
## The maximum time to check a connection before the pool hands it out.
## Set to `0s` for no timeout.
# recycle_timeout = "0s"

## The gRPC server options.
[grpc]
bind_addr = "127.0.0.1:3002"
server_addr = "127.0.0.1:3002"
runtime_size = 8
## The maximum receive message size for gRPC server.
max_recv_message_size = "512MB"
## The maximum send message size for gRPC server.
max_send_message_size = "512MB"
## The server side HTTP/2 keep-alive interval
http2_keep_alive_interval = "10s"
## The server side HTTP/2 keep-alive timeout.
http2_keep_alive_timeout = "3s"

## The HTTP server options.
[http]
addr = "127.0.0.1:4000"
timeout = "0s"
body_limit = "64MB"
## Enable the dedicated public HTTP API server (serves /v1 and /dashboard only).
enable_api_server = false
api_server_addr = "127.0.0.1:4006"

## Procedure storage options.
[procedure]

## Procedure max retry time.
max_retry_times = 12

## Initial retry delay of procedures, increases exponentially
retry_delay = "500ms"

## Auto split large values.
max_metadata_value_size = "1500KiB"

## Max running procedures.
## The maximum number of procedures that can be running at the same time.
## If the number of running procedures exceeds this limit, the procedure will be rejected.
max_running_procedures = 128

# Failure detectors options.
# GreptimeDB uses the Phi Accrual Failure Detector algorithm to detect datanode failures.
[failure_detector]

## Maximum acceptable φ before the peer is treated as failed.
## Lower values react faster but yield more false positives.
threshold = 8.0

## The minimum standard deviation of the heartbeat intervals.
## So tiny variations don't make φ explode. Prevents hypersensitivity when heartbeat intervals barely vary.
min_std_deviation = "100ms"

## The acceptable pause duration between heartbeats.
## Additional extra grace period to the learned mean interval before φ rises, absorbing temporary network hiccups or GC pauses.
acceptable_heartbeat_pause = "10000ms"

## Datanode options.
[datanode]

## Datanode client options.
[datanode.client]

## Operation timeout.
timeout = "10s"

## Connect server timeout. Defaults to `1s`; this example sets it to `10s`.
connect_timeout = "10s"

## `TCP_NODELAY` option for accepted connections.
tcp_nodelay = true

## The maximum receive message size for the gRPC client.
max_recv_message_size = "512MB"

## The maximum send message size for the gRPC client.
max_send_message_size = "512MB"

[wal]
# Available wal providers:
# - `raft_engine` (default): metasrv has no raft-engine wal config.
# - `kafka`: metasrv **have to be** configured with kafka wal config when using kafka wal provider in datanode.
# - `experimental_object_store` (GreptimeDB Enterprise only, preview): set the same `provider` and `prefix` as in datanode.
provider = "raft_engine"

# Kafka wal config.

## The broker endpoints of the Kafka cluster.
broker_endpoints = ["127.0.0.1:9092"]

## Automatically create topics for WAL.
## Set to `true` to automatically create topics for WAL.
## Otherwise, use topics named `topic_name_prefix_[0..num_topics)`
auto_create_topics = true

## Number of topics.
num_topics = 64

## Topic selector type.
## Available selector types:
## - `round_robin` (default)
selector_type = "round_robin"

## A Kafka topic is constructed by concatenating `topic_name_prefix` and `topic_id`.
topic_name_prefix = "greptimedb_wal_topic"

## Expected number of replicas of each partition.
replication_factor = 1

## Above which a topic creation operation will be cancelled.
create_topic_timeout = "30s"

## The connect timeout for kafka client.
## **It's only used when the provider is `kafka`**.
connect_timeout = "3s"

## The total timeout for a Kafka request, covering sending the request and waiting for the response.
## **It's only used when the provider is `kafka`**.
timeout = "5s"

# The Kafka SASL configuration.
# **It's only used when the provider is `kafka`**.
# Available SASL mechanisms:
# - `PLAIN`
# - `SCRAM-SHA-256`
# - `SCRAM-SHA-512`
# [wal.sasl]
# type = "SCRAM-SHA-512"
# username = "user_kafka"
# password = "secret"

# The Kafka TLS configuration.
# **It's only used when the provider is `kafka`**.
# [wal.tls]
# server_ca_cert_path = "/path/to/server_cert"
# client_cert_path = "/path/to/client_cert"
# client_key_path = "/path/to/key"

```

| Key                                           | Type    | Default                      | Descriptions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------- | ------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data_home`                                   | String  | `./greptimedb_data`          | The working home directory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `bind_addr`                                   | String  | Unset | Deprecated. Use `grpc.bind_addr` instead. If set, it overrides `grpc.bind_addr`. |
| `server_addr`                                 | String  | Unset | Deprecated. Use `grpc.server_addr` instead. If set, it overrides `grpc.server_addr`. |
| `store_addrs`                                 | Array   | `["127.0.0.1:2379"]`         | Store server address. Configure the address based on your backend type, for example:<br/>- Use `127.0.0.1:2379` to connect to etcd<br/>- Use `"password=password dbname=postgres user=postgres host=localhost port=5432"` to connect to postgres<br/>- Use `"mysql://user:password@ip:port/dbname"` to connect to mysql                                                                                                                                                                                                                                                                                               |
| `selector`                                    | String  | `round_robin`                | Datanode selector type.<br/>- `round_robin` (default value)<br/>- `lease_based`<br/>- `load_based`<br/>For details, see [Selector](/contributor-guide/metasrv/selector.md)                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `enable_region_failover`                      | Bool    | `false`                      | Whether to enable region failover.<br/>This feature is only available on GreptimeDB running on cluster mode and:<br/>- Using Remote WAL, the object store WAL (Enterprise, preview), or Local WAL with `allow_region_failover_on_local_wal` set to `true`<br/>- Using shared storage (e.g., S3).                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `region_failure_detector_initialization_delay` | String  | `10m`                        | The delay before starting region failure detection. This delay helps prevent Metasrv from triggering unnecessary region failovers before all Datanodes are fully started. Especially useful when the cluster is not deployed with GreptimeDB Operator and maintenance mode is not enabled. |
| `allow_region_failover_on_local_wal`          | Bool    | `false`                      | Whether to allow region failover on local WAL.<br/>**This option is not recommended to be set to true, because it may lead to data loss during failover.**                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `node_max_idle_time` | String | `24hours` | Idle time before a node registration becomes eligible for cleanup. For Datanodes, the shorter of this duration and five Datanode leases applies. |
| `backend_tls`                                 | --      | --                           | TLS configuration for kv store backend. Applicable for etcd, PostgreSQL, and MySQL backends. If TLS is configured here and in `store_addrs`, this section overrides `store_addrs` TLS settings. |
| `backend_tls.mode`                            | String  | `prefer`                     | TLS mode for the kv store backend. Options are `disable`, `prefer`, `require`, `verify_ca`, and `verify_full`. |
| `backend_tls.cert_path`                       | String  | --                           | File path for the client TLS certificate. |
| `backend_tls.key_path`                        | String  | --                           | File path for the client TLS private key. |
| `backend_tls.ca_cert_path`                    | String  | --                           | File path for the trusted CA certificate. |
| `backend_client`                              | --      | --                           | The backend client options.<br/>Currently, only applicable when using etcd as the metadata store.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `backend_client.keep_alive_timeout`           | String  | `3s`                         | The keep alive timeout for backend client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `backend_client.keep_alive_interval`          | String  | `10s`                        | The keep alive interval for backend client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `backend_client.connect_timeout`              | String  | `3s`                         | The connect timeout for backend client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `mysql_pool`                                  | --      | --                           | Connection pool options for the MySQL metadata backend.<br/>Metasrv opens one pool for metadata and one for leader election, and both use these options, so Metasrv holds up to twice `max_connections`.<br/>If `backend` is not `mysql_store`, Metasrv fails to start. |
| `mysql_pool.max_connections`                  | Integer | `10`                         | The maximum number of connections in each pool. Must be between 1 and 65535.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `mysql_pool.min_connections`                  | Integer | `0`                          | The minimum number of connections each pool keeps open.<br/>It must not exceed `max_connections`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `mysql_pool.acquire_timeout`                  | String  | `30s`                        | The maximum time to wait for a connection from the pool.<br/>Must be greater than `0s`; Metasrv fails to start when it is `0s`.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `mysql_pool.idle_timeout`                     | String  | `10m`                        | The maximum time an idle connection stays in the pool before it is closed.<br/>Set to `0s` to keep idle connections until `max_lifetime` retires them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `mysql_pool.max_lifetime`                     | String  | `30m`                        | The maximum lifetime of a connection. An expired connection is closed when it returns to the pool.<br/>Set to `0s` to keep connections until `idle_timeout` closes them.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `mysql_pool.test_before_acquire`              | Bool    | `true`                       | Whether to ping a connection before the pool hands it out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `postgres_pool`                               | --      | --                           | Connection pool options for the PostgreSQL metadata backend.<br/>Metasrv opens one pool for metadata and one for leader election, and both use these options, so Metasrv holds up to twice `max_size`.<br/>If `backend` is not `postgres_store`, Metasrv fails to start. |
| `postgres_pool.max_size`                      | Integer | Auto                         | The maximum number of connections in each pool. Must be between 1 and 65535.<br/>Defaults to the number of physical CPU cores × 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `postgres_pool.wait_timeout`                  | String  | `0s`                         | The maximum time to wait for a connection to become available.<br/>`recycle_timeout` bounds checking a connection before the pool hands it out, and `create_timeout` bounds creating a new one.<br/>Set to `0s` for no timeout.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `postgres_pool.create_timeout`                | String  | `0s`                         | The maximum time to create a new connection.<br/>Set to `0s` for no timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `postgres_pool.recycle_timeout`               | String  | `0s`                         | The maximum time to check a connection before the pool hands it out.<br/>Set to `0s` for no timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc`                                        | --      | --                           | The gRPC server options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `grpc.bind_addr`                              | String  | `127.0.0.1:3002`             | The address to bind the gRPC server.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc.server_addr`                            | String  | Unset | The communication server address for frontend and datanode to connect to metasrv. The `--grpc-server-addr` command-line option takes precedence, followed by the deprecated `server_addr`. If none is set, the server uses the IP address of the first network interface on the host, with the port of `grpc.bind_addr`. |
| `grpc.runtime_size`                           | Integer | `8`                          | The number of server worker threads. |
| `grpc.max_recv_message_size`                  | String  | `512MB`                      | The maximum receive message size for the gRPC server. |
| `grpc.max_send_message_size`                  | String  | `512MB`                      | The maximum send message size for the gRPC server.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `grpc.http2_keep_alive_interval`              | String  | `10s`                        | The server side HTTP/2 keep-alive interval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `grpc.http2_keep_alive_timeout`               | String  | `3s`                         | The server side HTTP/2 keep-alive timeout. |
| `http`                                        | --      | --                           | HTTP server options. |
| `http.addr`                                   | String  | `127.0.0.1:4000`             | HTTP server address. |
| `http.timeout`                                | String  | `0s`                         | HTTP request timeout. Set to `0s` to disable timeout. |
| `http.body_limit`                             | String  | `64MB`                       | HTTP max body size.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `http.enable_api_server`                      | Bool    | `false`                      | Whether to start the dedicated public HTTP API server. When enabled, a separate server is started at `api_server_addr` that serves only `/v1` APIs and `/dashboard`. The main HTTP server is kept for internal use. |
| `http.api_server_addr`                        | String  | `127.0.0.1:4006`             | The address to bind the dedicated public HTTP API server. Only takes effect when `enable_api_server` is `true`. |
| `backend`                                     | String  | `etcd_store`                 | The datastore for metasrv.<br/>- `etcd_store` (default)<br/>- `memory_store` (In memory metadata storage - only used for testing.)<br/>- `postgres_store`<br/>- `mysql_store`                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `meta_table_name`                             | String  | `greptime_metakv`            | Table name in RDS to store metadata. Effect when using a RDS kvbackend.<br/>**Only used when backend is RDS kvbackend.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `meta_schema_name`                            | String  | --                           | Optional PostgreSQL schema for metadata table and election table name qualification. When PostgreSQL public schema is not writable (e.g., PostgreSQL 15+ with restricted public), set this to a writable schema. GreptimeDB will use `meta_schema_name.meta_table_name`.<br/>**Only used when backend is `postgres_store`.**                                                                                                                                                                                                                                                                                           |
| `auto_create_schema`                          | Bool    | `true`                       | Automatically create PostgreSQL schema if it doesn't exist. When enabled, the system will execute `CREATE SCHEMA IF NOT EXISTS <schema_name>` before creating metadata tables. This is useful in production environments where manual schema creation may be restricted. Note: The PostgreSQL user must have CREATE SCHEMA permission for this to work.<br/>**Only used when backend is `postgres_store`.**                                                                                                                                                                                                           |
| `meta_election_lock_id`                       | Integer | `1`                          | Advisory lock id in PostgreSQL for election. Effect when using PostgreSQL as kvbackend<br/>**Only used when backend is `postgres_store`.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `procedure`                                   | --      | --                           | Procedure storage options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `procedure.max_retry_times`                   | Integer | `12`                         | Procedure max retry time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `procedure.retry_delay`                       | String  | `500ms`                      | Initial retry delay of procedures, increases exponentially. |
| `procedure.max_metadata_value_size`           | String  | `1500KiB`                    | Maximum size of a procedure metadata value before it is split into multiple backend entries.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `procedure.max_running_procedures`            | Integer | `128`                        | The maximum number of procedures that can be running at the same time. If the number of running procedures exceeds this limit, the procedure will be rejected.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `failure_detector`                            | --      | --                           | --                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `failure_detector.threshold`                  | Float   | `8.0`                        | Maximum acceptable φ before the peer is treated as failed.<br/>Lower values react faster but yield more false positives.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `failure_detector.min_std_deviation`          | String  | `100ms`                      | The minimum standard deviation of the heartbeat intervals.<br/>So tiny variations don't make φ explode. Prevents hypersensitivity when heartbeat intervals barely vary.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `failure_detector.acceptable_heartbeat_pause` | String  | `10000ms`                    | The acceptable pause duration between heartbeats.<br/>Additional extra grace period to the learned mean interval before φ rises, absorbing temporary network hiccups or GC pauses.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `datanode`                                    | --      | --                           | Datanode options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `datanode.client`                             | --      | --                           | Datanode client options.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `datanode.client.timeout`                     | String  | `10s`                        | Operation timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `datanode.client.connect_timeout`             | String  | `1s`                         | Connect server timeout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `datanode.client.tcp_nodelay`                 | Bool    | `true`                       | `TCP_NODELAY` option for accepted connections.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `datanode.client.max_recv_message_size`       | String  | `512MB`                      | The maximum receive message size for the gRPC client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `datanode.client.max_send_message_size`       | String  | `512MB`                      | The maximum send message size for the gRPC client.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal`                                         | --      | --                           | --                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.provider`                                | String  | `raft_engine`                | --                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.broker_endpoints`                        | Array   | --                           | The broker endpoints of the Kafka cluster.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `wal.auto_prune_interval`                     | String  | `30m`                        | Interval of automatically WAL pruning.<br/>Set to `0s` to disable automatically WAL pruning which delete unused remote WAL entries periodically.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wal.auto_prune_logical_delete`               | Bool    | `false`                      | Whether automatic WAL pruning only updates metadata and skips Kafka `DeleteRecords`. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-configuration). |
| `wal.flush_trigger_size`                      | String  | `512MB`                      | Estimated WAL size of a region above which Metasrv triggers a flush of the region. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-configuration). |
| `wal.checkpoint_trigger_size`                 | String  | `128MB`                      | Estimated WAL size of a region above which Metasrv triggers a checkpoint of the region. See [Remote WAL configuration](/user-guide/deployments-administration/wal/remote-wal/configuration.md#metasrv-configuration). |
| `wal.auto_prune_parallelism`                  | Integer | `10`                         | Concurrent task limit for automatically WAL pruning. Each task is responsible for WAL pruning for a kafka topic.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wal.num_topics`                              | Integer | `64`                         | Number of topics.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `wal.selector_type`                           | String  | `round_robin`                | Topic selector type.<br/>Available selector types:<br/>- `round_robin` (default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wal.topic_name_prefix`                       | String  | `greptimedb_wal_topic`       | A Kafka topic is constructed by concatenating `topic_name_prefix` and `topic_id`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `wal.replication_factor`                      | Integer | `1`                          | Expected number of replicas of each partition.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `wal.create_topic_timeout`                    | String  | `30s`                        | Above which a topic creation operation will be cancelled.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `wal.connect_timeout`                         | String  | `3s`                         | The connect timeout for kafka client.<br/>**It's only used when the provider is `kafka`**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `wal.timeout`                                 | String  | `5s`                         | The total timeout for a Kafka request, covering sending the request and waiting for the response.<br/>**It's only used when the provider is `kafka`**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `wal.sasl`                                    | String  | --                           | The Kafka SASL configuration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `wal.sasl.type`                               | String  | --                           | The SASL mechanisms, available values: `PLAIN`, `SCRAM-SHA-256`, `SCRAM-SHA-512`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `wal.sasl.username`                           | String  | --                           | The SASL username.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.sasl.password`                           | String  | --                           | The SASL password.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wal.tls`                                     | String  | --                           | The Kafka TLS configuration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `wal.tls.server_ca_cert_path`                 | String  | --                           | The path of trusted server ca certs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `wal.tls.client_cert_path`                    | String  | --                           | The path of client cert (Used for enable mTLS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `wal.tls.client_key_path`                     | String  | --                           | The path of client key (Used for enable mTLS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
