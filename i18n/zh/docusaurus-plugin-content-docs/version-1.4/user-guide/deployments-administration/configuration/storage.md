---
keywords: [存储, S3, OSS, GCS, Azure Blob, HDFS, 对象存储缓存, 存储提供商, 配置]
description: GreptimeDB 的数据目录、对象存储、凭证、HTTP 客户端、存储提供商和对象存储缓存选项。
---

# 存储选项

`存储`选项在 `datanode` 和 `standalone` 模式下有效，它指定了数据库数据目录和其他存储相关的选项。

Datanode 和 Standalone 启动时会逐一探测所有非 File 存储，包括 `[[storage.providers]]` 中的存储提供方。启动探测默认开启（`storage.probe_on_startup = true`）。检查会在各存储根目录的 `.greptime_probe/` 下写入、读取、覆盖、列举并删除临时对象。探测失败会阻止启动。如果凭据只允许访问更窄的前缀，请先在该前缀下确认所需的操作都能成功，再在 `[storage]` 中设置 `probe_on_startup = false`。此设置会关闭所有存储提供方的启动探测。

GreptimeDB 支持将数据保存在本地文件系统，AWS S3 以及其兼容服务（比如 MinIO、RustFS、digitalocean space、腾讯 COS、百度对象存储（BOS）等），Azure Blob Storage、阿里云 OSS 和 HDFS（Hadoop Distributed File System）。

| 选项    | 键                | 类型   | 描述                                                |
| ------- | ----------------- | ------ | --------------------------------------------------- |
| storage |                   |        | 存储选项                                            |
|         | type              | 字符串 | 存储类型，支持 "File"、"S3"、"Gcs"、"Azblob"、"Oss" 和 "Hdfs"。           |
| File    |                   |        | 本地文件存储选项，当 type="File" 时有效             |
|         | data_home         | 字符串 | 数据库存储根目录，默认为 "./greptimedb_data"          |
|         | copy_root         | 字符串 | 单机模式下 SQL 访问本地文件的根目录（默认为 `<data_home>/copy`）。`COPY` 语句和外部表中的相对路径将在该目录下解析；仅当绝对路径位于该目录内时才被接受。分布式部署始终禁止 SQL 访问本地文件。升级指引请参阅[迁移本地 SQL 文件访问](/user-guide/deployments-administration/migrate-local-sql-file-access.md)。 |
| S3      |                   |        | AWS S3 存储选项，当 type="S3" 时有效                |
|         | name            | 字符串 |  存储提供商名字，默认为 `S3`               |
|         | bucket            | 字符串 | S3 桶名称                                           |
|         | root              | 字符串 | S3 桶中的根路径                                     |
|         | endpoint          | 字符串 | S3 的 API 端点                                      |
|         | region            | 字符串 | S3 区域                                             |
|         | access_key_id     | 字符串 | S3 访问密钥 id                                      |
|         | secret_access_key | 字符串 | S3 秘密访问密钥                                     |
|         | enable_virtual_host_style | 布尔值 | 使用 virtual-host-style 域名而不是 path-style 域名调用 API，默认为 false |
| Oss     |                   |        | 阿里云 OSS 存储选项，当 type="Oss" 时有效           |
|         | name            | 字符串 |  存储提供商名字，默认为 `Oss`               |
|         | bucket            | 字符串 | OSS 桶名称                                          |
|         | root              | 字符串 | OSS 桶中的根路径                                    |
|         | endpoint          | 字符串 | OSS 的 API 端点                                     |
|         | access_key_id     | 字符串 | OSS 访问密钥 id                                     |
|         | access_key_secret | 字符串 | OSS 秘密访问密钥                                    |
| Azblob  |                   |        | Azure Blob 存储选项，当 type="Azblob" 时有效        |
|         | name            | 字符串 |  存储提供商名字，默认为 `Azblob`               |
|         | container         | 字符串 | 容器名称                                            |
|         | root              | 字符串 | 容器中的根路径                                      |
|         | endpoint          | 字符串 | Azure Blob 存储的 API 端点                          |
|         | account_name      | 字符串 | Azure Blob 存储的账户名                             |
|         | account_key       | 字符串 | 访问密钥                                            |
|         | sas_token         | 字符串 | 共享访问签名                                        |
| Gcs     |                   |        | Google Cloud Storage 存储选项，当 type="Gcs" 时有效 |
|         | name            | 字符串 |  存储提供商名字，默认为 `Gcs`               |
|         | root              | 字符串 | GCS 桶中的根路径                                    |
|         | bucket            | 字符串 | GCS 桶名称                                          |
|         | scope             | 字符串 | GCS 权限                                            |
|         | credential_path   | 字符串 | GCS 访问证书                                        |
|         | endpoint          | 字符串 | GCS 的 API 端点                                     |
| Hdfs | | | HDFS 存储选项，`type="Hdfs"` 时生效。 |
| | name | String | 存储后端名称。 |
| | root | String | HDFS 数据根目录。 |
| | name_node | String | NameNode URI，例如 `hdfs://127.0.0.1:9000`。 |
| | options | Map | 传给 HDFS 客户端的字符串键值对。 |

文件存储配置范例：

```toml
[storage]
data_home = "./greptimedb_data"
type = "File"
```

s3 配置范例：

```toml
[storage]
type = "S3"
bucket = "test_greptimedb"
root = "/greptimedb"
access_key_id = "<access key id>"
secret_access_key = "<secret access key>"
```

## HDFS

`datanode` 和 `standalone` 支持通过 `Hdfs` 后端保存数据文件。官方默认构建包含 HDFS 支持；自定义构建需要启用 `hdfs-object-store` feature。

```toml
[storage]
type = "Hdfs"
root = "/greptimedb"
name_node = "hdfs://127.0.0.1:9000"

[storage.options]
"dfs.client.block.write.replace-datanode-on-failure.enable" = "true"
```

## 阿里云 OSS 凭证

阿里云 OSS 按以下顺序获取凭证，使用第一个可用的凭证：

1. `storage` 中配置的 AccessKey。
2. 环境变量中的 AccessKey。
3. OIDC 凭证（`AssumeRoleWithOIDC`），包括 ACK 中配置的 RRSA 角色。
4. 从实例元数据获取的 ECS RAM Role 凭证。

在 ACK 中，如果 RRSA 和 ECS RAM Role 凭证同时可用，OSS 会使用 RRSA 角色。
无需设置 `ALIBABA_CLOUD_ECS_METADATA_DISABLED=true` 来选择该角色。

## 存储服务的 http 客户端

`[storage.http_client]` 设置了向存储服务发送请求的 http 客户端的各种配置。

仅当存储服务类型是“S3”，“Oss”，“Azblob”或“Gcs”时生效。

| Key                      | 类型  | 默认值        | 含义                                                          |
|--------------------------|-----|------------|-------------------------------------------------------------|
| `pool_max_idle_per_host` | 数字  | `1024`       | http 连接池中对每个 host 的最大空闲连接数。                                 |
| `connect_timeout`        | 字符串 | `30s` | http 客户端在进行连接时的超时                                           |
| `timeout`                | 字符串 | `30s` | 总的 http 请求超时，包括了从建立连接到接收完返回值为止的时间。也可视为一个请求从开始到结束的一个完整的截止时间。 |
| `pool_idle_timeout`      | 字符串 | `90s` | 对空闲连接进行保活（ "keep-alive" ）的超时。                               |

## 存储引擎提供商

`[[storage.providers]]` 用来设置存储引擎的提供商列表。基于这个配置，你可以为每张表指定不同的存储引擎，具体请参考 [create table](/reference/sql/create.md#create-table):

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

所有配置的这些存储引擎提供商的 `name` 都可以在创建表时用作 `storage` 选项。

对于同样提供商的存储，比如你希望使用不同 S3 bucket 来作为不同表的存储引擎，你就可以设置不同的 `name`，并在创建表的时候指定 `storage` 选项。

## 对象存储缓存

在使用 AWS S3、阿里云 OSS 或 Azure Blob Storage 等远程存储服务时，查询过程中获取数据通常会很耗时，尤其在公有云环境。为了解决这个问题，GreptimeDB 提供了写入缓存机制来加速重复数据的访问。

你可以通过修改 mito 的配置调整缓存的大小和行为。

```toml
[[region_engine]]
[region_engine.mito]

write_cache_size = "10GiB"
# 在写入缓存未命中时从对象存储下载文件填充缓存
enable_refill_cache_on_read = true
```

默认情况下，当查询时发生缓存未命中，GreptimeDB 会自动从对象存储下载文件填充写入缓存（`enable_refill_cache_on_read = true`）。这可以提高后续查询性能，使频繁访问的数据保留在写入缓存中。如果你想减少网络流量或存储成本，可以通过设置 `enable_refill_cache_on_read = false` 来禁用此行为。

更详细的信息请参阅[性能调优技巧](/user-guide/deployments-administration/performance-tuning/performance-tuning-tips.md)。
