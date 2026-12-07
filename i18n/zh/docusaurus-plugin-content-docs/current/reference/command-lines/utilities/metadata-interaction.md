---
keywords: [GreptimeDB CLI, 元数据交互, 键值操作, 表元数据, 存储后端]
description: 使用 CLI 与 GreptimeDB 元数据交互的指南，包括键值操作、表元数据检索、写入和删除。
---

# 元数据交互

`greptime cli meta` 命令可以用于与 GreptimeDB 集群的元数据进行交互。

:::warning 警告
如果表使用对象存储 WAL，不要用 `put` 和 `del` 命令修改它的路由或删除它的元数据，否则尚未 flush 的写入可能丢失，而且不报任何错误。参见[不要手动修改路由](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。
:::


## 公共选项

| 选项                                    | 描述                                                                                                                                                                                                                                                                                           | 默认值          | 值                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------- |
| `--store-addrs <STORE_ADDRS>...`        | 元数据存储服务地址。可以是 etcd、postgres 或 mysql。 <br/>对于 postgres 存储，格式为：`"password=password dbname=postgres user=postgres host=localhost port=5432"`。  <br/>对于 etcd 存储，格式为：`"127.0.0.1:2379"`。 <br/>对于 mysql 存储，格式为：`"mysql://user:password@ip:port/dbname"` | -               | -                                                     |
| `--max-txn-ops <MAX_TXN_OPS>`           | 单个事务中操作的最大数量。仅在使用 [etcd-store] 时使用                                                                                                                                                                                                                                         | 128             | -                                                     |
| `--backend <BACKEND>`                   | 元数据存储后端类型                                                                                                                                                                                                                                                                             | etcd-store      | etcd-store, memory-store, postgres-store, mysql-store |
| `--store-key-prefix <STORE_KEY_PREFIX>` | 元数据存储前缀缀                                                                                                                                                                                                                                                                               | -               | -                                                     |
| `--meta-table-name <META_TABLE_NAME>`   | 元数据存储的表名。元数据存储后端为 [postgres-store] 或 [mysql-store] 时使用                                                                                                                                                                                                                   | greptime_metakv | -                                                     |
| `--meta-schema-name <META_SCHEMA_NAME>` | 元数据表所在的 PostgreSQL schema，必须与 Metasrv 的 `meta_schema_name` 配置一致。未设置时使用连接的 `search_path`。仅在后端为 `postgres-store` 时使用 | - | - |
| `--backend-tls-mode <BACKEND_TLS_MODE>` | 连接元数据存储（etcd、PostgreSQL 或 MySQL）的 TLS 模式，需与元数据存储的 TLS 要求一致 | disable | disable, prefer, require, verify-ca, verify-full |
| `--backend-tls-cert-path <BACKEND_TLS_CERT_PATH>` | 连接元数据存储时使用的客户端证书文件路径 | "" | - |
| `--backend-tls-key-path <BACKEND_TLS_KEY_PATH>` | 连接元数据存储时使用的客户端私钥文件路径 | "" | - |
| `--backend-tls-ca-cert-path <BACKEND_TLS_CA_CERT_PATH>` | 连接元数据存储时使用的 CA 证书文件路径 | "" | - |



## 获取键值对

### 命令语法

```bash
greptime cli meta get key [OPTIONS] [KEY]
```

### 选项

| 选项              | 描述                                                                    | 默认值 |
| ----------------- | ----------------------------------------------------------------------- | ------ |
| `--prefix`        | 是否执行前缀查询。如果为 true，则返回所有键值对，其中键以给定的前缀开头 | false  |
| `--limit <LIMIT>` | 返回的最大键值对数量。如果为 0，则返回所有键值对                        | 0      |

## 获取表元数据

### 命令语法

```bash
greptime cli meta get table [OPTIONS]
```

### 选项

| 选项                            | 描述                   | 默认值   |
| ------------------------------- | ---------------------- | -------- |
| `--table-id <TABLE_ID>`         | 通过表 ID 获取表元数据 | -        |
| `--table-name <TABLE_NAME>`     | 通过表名获取表元数据   | -        |
| `--schema-name <SCHEMA_NAME>`   | 所属数据库的名称       | public   |
| `--catalog-name <CATALOG_NAME>` | 所属 catalog 的名称    | greptime |
| `--pretty`                      | 美化输出               | -        |


## 写入键值对

不要用该命令修改使用对象存储 WAL 的表的元数据，否则[尚未 flush 的写入可能丢失](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。

### 命令语法

```bash
greptime cli meta put key [OPTIONS] [KEY]
```

### 选项

| 选项            | 描述                                 | 默认值 |
| --------------- | ------------------------------------ | ------ |
| `--value-stdin` | 从标准输入读取要写入的值             | -      |
| `--no-validate` | 写入前跳过元数据校验                 | false  |

:::note
`--value-stdin` 为必填项。
:::

## 写入表元数据

### 写入表信息

#### 命令语法

```bash
greptime cli meta put table info [OPTIONS]
```

#### 选项

| 选项                            | 描述                                                  | 默认值   |
| ------------------------------- | ----------------------------------------------------- | -------- |
| `--table-id <TABLE_ID>`         | 通过表 ID 选择表                                      | -        |
| `--table-name <TABLE_NAME>`     | 通过表名选择表                                        | -        |
| `--schema-name <SCHEMA_NAME>`   | 所属数据库的名称                                      | public   |
| `--catalog-name <CATALOG_NAME>` | 所属 catalog 的名称                                   | greptime |
| `--value-stdin`                 | 从标准输入读取 JSON 编码的 `TableInfoValue`（必填）   | -        |

### 写入表路由

不要对使用对象存储 WAL 的表执行该命令，否则[尚未 flush 的写入可能丢失](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。请改用 [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md)。

#### 命令语法

```bash
greptime cli meta put table route [OPTIONS]
```

#### 选项

| 选项                            | 描述                                                   | 默认值   |
| ------------------------------- | ------------------------------------------------------ | -------- |
| `--table-id <TABLE_ID>`         | 通过表 ID 选择表                                       | -        |
| `--table-name <TABLE_NAME>`     | 通过表名选择表                                         | -        |
| `--schema-name <SCHEMA_NAME>`   | 所属数据库的名称                                       | public   |
| `--catalog-name <CATALOG_NAME>` | 所属 catalog 的名称                                    | greptime |
| `--value-stdin`                 | 从标准输入读取 JSON 编码的 `TableRouteValue`（必填）   | -        |

<AnchorAlias id="delete-key-value-pair" />

## 删除键值对

不要删除使用对象存储 WAL 的表的元数据，否则 [Datanode 可能删除它们的 WAL](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。如需删除表，请使用 `DROP TABLE`。

### 命令语法

```bash
greptime cli meta del key [OPTIONS] [KEY]
```

### 选项


| Option     | 描述                       | 默认值 |
| ---------- | -------------------------- | ------ |
| `--prefix` | 删除具有给定前缀的键值对。 | false  |


## 删除表元数据

不要删除使用对象存储 WAL 的表的元数据，否则 [Datanode 可能删除它们的 WAL](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。如需删除表，请使用 `DROP TABLE`。

### 命令语法

```bash
greptime cli meta del table [OPTIONS]
```

#### 选项

| Option                          | 描述                   | 默认值   |
| ------------------------------- | ---------------------- | -------- |
| `--table-id <TABLE_ID>`         | 通过表 ID 获取表元数据 | -        |
| `--table-name <TABLE_NAME>`     | 通过表名获取表元数据   | -        |
| `--schema-name <SCHEMA_NAME>`   | 表所属数据库的名称     | public   |
| `--catalog-name <CATALOG_NAME>` | 表所属 catalog 的名称  | greptime |


## 示例

### 获取单个键值对

```bash
greptime cli meta get key --store-addrs=$ENDPOINT \
    --backend=postgres-store \
    __table_name/greptime/public/metric_table_2
```

输出: 

```json
__table_name/greptime/public/metric_table_2
{"table_id":1059}
```

### 获取所有具有给定前缀的键值对

输出:
```bash
greptime cli meta get key --prefix \
    --store-addrs=$ENDPOINT \
    --backend=postgres-store \
    __table_name/greptime/public
```

```json
__table_name/greptime/public/greptime_physical_table
{"table_id":1057}
__table_name/greptime/public/metric_table_1
{"table_id":1058}
__table_name/greptime/public/metric_table_2
{"table_id":1059}
```

### 通过表 ID 获取表元数据

```bash
greptime cli meta get table --table-id=1059 \
    --store-addrs=$ENDPOINT \
    --backend=postgres-store
```

输出: 

```json
__table_info/1059
{
  "table_info": {
    "ident": {
      "table_id": 1059,
      "version": 0
    },
    "name": "metric_table_2",
    "desc": null,
    "catalog_name": "greptime",
    "schema_name": "public",
    "meta": {
      "schema": {
        "column_schemas": [
          {
            "name": "app",
            "data_type": {
              "String": null
            },
            "is_nullable": true,
            "is_time_index": false,
            "default_constraint": null,
            "metadata": {}
          },
          ...
        ],
        "timestamp_index": 2,
        "version": 0
      },
      "primary_key_indices": [
        0,
        ...
      ],
      "value_indices": [
        3
      ],
      "engine": "metric",
      "next_column_id": 8,
      "region_numbers": [
        0,
        ...
      ],
      "options": {
        "write_buffer_size": null,
        "ttl": null,
        "skip_wal": false,
        "extra_options": {
          "on_physical_table": "greptime_physical_table"
        }
      },
      "created_on": "2025-06-17T14:53:14.639207075Z",
      "partition_key_indices": []
    },
    "table_type": "Base"
  },
  "version": 0
}
__table_route/1059
{
  "type": "logical",
  "physical_table_id": 1057,
  "region_ids": [
    4548370366464,
    4548370366465,
    ...
  ]
}
```

### 通过表名获取表元数据

```bash
greptime cli meta get table --table-name=metric_table_2 \
    --schema-name=public \
    --store-addrs=$ENDPOINT \
    --backend=postgres-store
```

输出: 与上述命令的输出相同。

### 写入表信息

```bash
cat table_info.json | greptime cli meta put table info \
    --table-id=1059 \
    --store-addrs=$ENDPOINT \
    --backend=postgres-store \
    --value-stdin
```

输出:
```bash
Table(1059) info updated
```

### 写入表路由

不要对使用对象存储 WAL 的表执行该命令，否则[尚未 flush 的写入可能丢失](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。请改用 [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md)。

```bash
cat table_route.json | greptime cli meta put table route \
    --table-id=1059 \
    --store-addrs=$ENDPOINT \
    --backend=postgres-store \
    --value-stdin
```

输出:
```bash
Table(1059) route updated
```

## 删除不存在的键值对

```bash
greptime cli meta del key  --store-addrs=$ENDPOINT \
    --backend=postgres-store \
    non_existent_key
```

输出(返回删除的键值对数量):
```bash
0
```

## 删除键值对

不要删除使用对象存储 WAL 的表的元数据，否则 [Datanode 可能删除它们的 WAL](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。如需删除表，请使用 `DROP TABLE`。

```bash
greptime cli meta del key  --store-addrs=$ENDPOINT \
    --backend=postgres-store \
    __table_name/greptime/public/metric_table_3
```

输出(返回删除的键值对数量):
```bash
1
```

## 删除表元数据

不要删除使用对象存储 WAL 的表的元数据，否则 [Datanode 可能删除它们的 WAL](/enterprise/deployments-administration/object-store-wal.md#不要手动修改路由)。如需删除表，请使用 `DROP TABLE`。

```bash
greptime cli meta del table --table-id=1059 \
    --store-addrs=$ENDPOINT \
    --backend=postgres-store
```

输出:
```bash
Table(1059) deleted
```
