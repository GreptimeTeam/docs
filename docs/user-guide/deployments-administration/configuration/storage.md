---
keywords: [storage, S3, OSS, GCS, Azure Blob, HDFS, object storage cache, storage providers, configuration]
description: Data directory, object storage, credentials, HTTP client, storage providers, and object storage cache options for GreptimeDB.
---

# Storage Options

The `storage` options are valid in datanode and standalone mode, which specify the database data directory and other storage-related options.

Datanode and Standalone probe each non-File store at startup, including entries in `[[storage.providers]]`. The probe is enabled by default (`storage.probe_on_startup = true`). It writes, reads, overwrites, lists and deletes a temporary object under `.greptime_probe/` at the store root. A failed probe stops startup. If credentials are intentionally restricted to a narrower prefix, verify the required operations there before setting `probe_on_startup = false` in `[storage]`. This disables checks for all providers.

GreptimeDB supports storing data in local file system, AWS S3 and compatible services (including MinIO, RustFS, digitalocean space, Tencent Cloud Object Storage(COS), Baidu Object Storage(BOS) and so on), Azure Blob Storage, Aliyun OSS, and Hadoop Distributed File System (HDFS).

| Option  | Key                       | Type    | Description                                                                      |
| ------- | ------------------------- | ------- | -------------------------------------------------------------------------------- |
| storage |                           |         | Storage options                                                                  |
|         | type                      | String  | Storage type, supports "File", "S3", "Gcs", "Azblob", "Oss", and "Hdfs".         |
| File    |                           |         | Local file storage options, valid when type="File"                               |
|         | data_home                 | String  | Database storage root directory, "./greptimedb_data" by default                  |
|         | copy_root                 | String  | Root directory for standalone SQL access to local files (default `<data_home>/copy`). Relative paths in `COPY` and external tables are resolved below this directory; absolute paths are accepted only when they fall inside it. Distributed deployments always reject local-file SQL access. See [Migrate Local SQL File Access](/user-guide/deployments-administration/migrate-local-sql-file-access.md) for upgrade guidance. |
| S3      |                           |         | AWS S3 storage options, valid when type="S3"                                     |
|         | name                      | String  | The storage provider name, default is `S3`                                       |
|         | bucket                    | String  | The S3 bucket name                                                               |
|         | root                      | String  | The root path in S3 bucket                                                       |
|         | endpoint                  | String  | The API endpoint of S3                                                           |
|         | region                    | String  | The S3 region                                                                    |
|         | access_key_id             | String  | The S3 access key id                                                             |
|         | secret_access_key         | String  | The S3 secret access key                                                         |
|         | enable_virtual_host_style | Boolean | Send API requests in virtual host style instead of path style. Default is false. |
| Oss     |                           |         | Aliyun OSS storage options, valid when type="Oss"                                |
|         | name                      | String  | The storage provider name, default is `Oss`                                      |
|         | bucket                    | String  | The OSS bucket name                                                              |
|         | root                      | String  | The root path in OSS bucket                                                      |
|         | endpoint                  | String  | The API endpoint of OSS                                                          |
|         | access_key_id             | String  | The OSS AccessKey ID                                                             |
|         | access_key_secret         | String  | The OSS AccessKey Secret                                                         |
| Azblob  |                           |         | Azure Blob Storage options, valid when type="Azblob"                             |
|         | name                      | String  | The storage provider name, default is `Azblob`                                   |
|         | container                 | String  | The container name                                                               |
|         | root                      | String  | The root path in container                                                       |
|         | endpoint                  | String  | The API endpoint of Azure Blob Storage                                           |
|         | account_name              | String  | The account name of Azure Blob Storage                                           |
|         | account_key               | String  | The access key                                                                   |
|         | sas_token                 | String  | The shared access signature                                                      |
| Gcs     |                           |         | Google Cloud Storage options, valid when type="Gcs"                              |
|         | name                      | String  | The storage provider name, default is `Gcs`                                      |
|         | root                      | String  | The root path in the GCS bucket                                                      |
|         | bucket                    | String  | The GCS bucket name                                                              |
|         | scope                     | String  | The GCS service scope                                                            |
|         | credential_path           | String  | The GCS credentials path                                                         |
|         | endpoint                  | String  | The API endpoint of GCS                                                          |
| Hdfs | | | HDFS storage options, valid when `type="Hdfs"`. |
| | name | String | Storage provider name. |
| | root | String | Data root in HDFS. |
| | name_node | String | NameNode URI, such as `hdfs://127.0.0.1:9000`. |
| | options | Map | String key-value options passed to the HDFS client. |

A file storage sample configuration:

```toml
[storage]
data_home = "./greptimedb_data"
type = "File"
```

A S3 storage sample configuration:

```toml
[storage]
type = "S3"
bucket = "test_greptimedb"
root = "/greptimedb"
access_key_id = "<access key id>"
secret_access_key = "<secret access key>"
```

## HDFS

`datanode` and `standalone` support HDFS for data files through the `Hdfs` backend. Official default builds include HDFS support; custom builds require the `hdfs-object-store` feature.

```toml
[storage]
type = "Hdfs"
root = "/greptimedb"
name_node = "hdfs://127.0.0.1:9000"

[storage.options]
"dfs.client.block.write.replace-datanode-on-failure.enable" = "true"
```

## Aliyun OSS credentials

Aliyun OSS uses the first available credentials in the following order:

1. AccessKey configured in `storage`.
2. AccessKey from environment variables.
3. OIDC credentials (`AssumeRoleWithOIDC`), including RRSA roles configured for ACK.
4. ECS RAM Role credentials from instance metadata.

On ACK, if both RRSA and ECS RAM Role credentials are available, OSS uses the
RRSA role. You do not need to set `ALIBABA_CLOUD_ECS_METADATA_DISABLED=true` to
select it.

## Storage http client

`[storage.http_client]` sets the options for the http client that is used to send requests to the storage service.

Only applied for storage types "S3", "Oss", "Azblob" and "Gcs".

| Key                      | Type    | Default            | Description                                                                                                                                        |
| ------------------------ | ------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pool_max_idle_per_host` | Integer | `1024` | The maximum idle connection per host allowed in the pool.                                                                                          |
| `connect_timeout`        | String  | `30s` | The timeout for only the connect phase of a http client.                                                                                           |
| `timeout`                | String  | `30s` | The total request timeout, applied from when the request starts connecting until the response body has finished. Also considered a total deadline. |
| `pool_idle_timeout`      | String  | `90s` | The timeout for idle sockets being kept-alive.                                                                                                     |

## Storage engine provider

`[[storage.providers]]` setups the table storage engine providers. Based on these providers, you can create a table with a specified storage, see [create table](/reference/sql/create.md#create-table):

```toml
# Allows using multiple storages
[[storage.providers]]
name = "S3"
type = "S3"
bucket = "test_greptimedb"
root = "/greptimedb"
access_key_id = "<access key id>"
secret_access_key = "<secret access key>"

[[storage.providers]]
name = "Gcs"
type = "Gcs"
bucket = "test_greptimedb"
root = "/greptimedb"
credential_path = "<gcs credential path>"
```

All configured providers' names can be used as the `storage` option when creating tables.

For storage from the same provider, if you want to use different S3 buckets as storage engines for different tables, you can set different `name` values and specify the `storage` option when creating the table.

## Object storage cache

When using remote storage services like AWS S3, Alibaba Cloud OSS, or Azure Blob Storage, fetching data during queries can be time-consuming. To address this, GreptimeDB provides a write cache mechanism to speed up repeated data access.

You can configure the cache size and behavior in the mito config if you don't want to use the default values.

```toml
[[region_engine]]
[region_engine.mito]

write_cache_size = "10GiB"
# Download files from object storage to fill the cache on write cache miss
enable_refill_cache_on_read = true
```

By default, GreptimeDB automatically downloads files from object storage to fill the write cache when there's a cache miss during queries (`enable_refill_cache_on_read = true`). This improves subsequent query performance by keeping frequently accessed data in the write cache. You can disable this behavior by setting `enable_refill_cache_on_read = false` if you want to minimize network traffic or storage costs.

Read [Performance Tuning Tips](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md) for more detailed info.
