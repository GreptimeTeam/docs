---
keywords: [Configuration, Local WAL, GreptimeDB Datanode, GreptimeDB]
description: This section describes how to configure the Local WAL for GreptimeDB Datanode component.
---
# Local WAL

This section describes how to configure the local WAL for GreptimeDB Datanode component. 

```toml
[wal]
provider = "raft_engine"
file_size = "128MB"
purge_threshold = "1GB"
purge_interval = "1m"
read_batch_size = 128
sync_write = false
sync_period = "5s"
```

## Options

If you are using Helm Chart to deploy GreptimeDB, you can refer to [Common Helm Chart Configurations](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md) to learn how to configure the Datanode by injecting configuration files.

| Configuration Option | Description                                                                                                          | Default Value     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `provider`           | The provider of the WAL. Options: `raft_engine` (local file system storage), `kafka` (remote WAL storage in Kafka), `noop` (no-op WAL provider), or `experimental_object_store` ([object store WAL](/user-guide/deployments-administration/wal/object-store-wal.md), experimental in standalone mode; [cluster mode](/enterprise/deployments-administration/object-store-wal.md) is an Enterprise preview) | `"raft_engine"`   |
| `dir`                | The directory where to write logs                                                                                    | `{data_home}/wal` |
| `file_size`          | The size of single WAL log file                                                                                      | `128MB`           |
| `purge_threshold`    | The threshold of the WAL size to trigger purging                                                                     | `1GB`             |
| `purge_interval`     | The interval to trigger purging                                                                                      | `1m`              |
| `read_batch_size`    | The read batch size                                                                                                  | `128`             |
| `sync_write`         | Whether to fsync each write before acknowledging it. When `false`, acknowledged writes that have not been fsynced can be lost if the node fails suddenly | `false`           |
| `sync_period`        | The interval between periodic fsync operations                                                                       | `5s`              |

## Best practices

### Using a separate High-Performance Volume for WAL
It is beneficial to configure a separate volume for the WAL (Write-Ahead Log) directory when deploying GreptimeDB. This setup allows you to:

- Leverage a high-performance disk—either a dedicated physical volume or one provisioned via a custom `StorageClass`.
- Isolate WAL I/O from cache file access, reducing I/O contention and enhancing overall system performance.

If you are using Helm Chart to deploy GreptimeDB, you can refer to [Common Helm Chart Configurations](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md) to learn how to configure a dedicated WAL volume.
