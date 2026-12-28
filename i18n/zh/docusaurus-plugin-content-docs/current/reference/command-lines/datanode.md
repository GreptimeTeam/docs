---
keywords: [GreptimeDB datanode, 命令行界面, datanode 配置, datanode 启动, datanode 选项, datanode 示例]
description: GreptimeDB datanode 的启动与诊断命令行选项和示例。
---

# Datanode

`greptime datanode` 命令提供了用于管理和基准测试 datanode 实例的子命令。

## start

启动 datanode 服务。

### 选项

运行以下命令查看当前二进制支持的选项：

```
greptime datanode start --help
```

| 选项                                  | 描述                                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `-c`/`--config-file <CONFIG_FILE>`    | Datanode 的配置文件                                                                                                                             |
| `--strict` | 启动时拒绝包含未知配置项的 TOML 文件。默认情况下，服务会记录 `ERROR` 级别的日志并忽略未知配置项。 |
| `--data-home <DATA_HOME>`             | 数据库存储 home 目录                                                                                                                            |
| `--env-prefix <ENV_PREFIX>`           | 配置的环境变量前缀，默认为`GREPTIMEDB_DATANODE`                                                                                                 |
| `--http-addr <HTTP_ADDR>`             | HTTP 服务器地址                                                                                                                                 |
| `--http-timeout <HTTP_TIMEOUT>`       | HTTP 超时设置，单位秒                                                                                                                           |
| `--log-dir <LOG_DIR>`                 | 日志目录                                                                                                                                        |
| `--log-level <LOG_LEVEL>`             | 日志级别                                                                                                                                        |
| `--metasrv-addrs <METASRV_ADDRS>...`  | Metasrv 服务器列表                                                                                                                              |
| `--node-id <NODE_ID>`                 | 节点 ID                                                                                                                                         |
| `--grpc-bind-addr <GRPC_BIND_ADDR>`     | gRPC 服务绑定地址                                                                                                                               |
| `--grpc-server-addr <GRPC_SERVER_ADDR>` | 该地址用于来自主机外部的连接和通信。如果留空或未设置，服务器将自动使用主机上第一个网络接口的 IP 地址，其端口号与 `grpc_bind_addr` 中指定的相同； |
| `--wal-dir <WAL_DIR>`                 | 使用 Raft Engine 作为 WAL 后端时覆盖 WAL 目录                                                                                                    |

所有的 `addr` 类选项都是 `ip:port` 形式的字符串。

### 示例

#### 使用配置启动服务

使用配置文件启动 Datanode 实例：

```sh
greptime datanode start -c config/datanode.example.toml
```

使用命令行参数启动 Datanode，并指定 gRPC 服务地址、Metasrv 地址和 Datanode ID：

```sh
greptime datanode start --grpc-bind-addr=0.0.0.0:4001 --metasrv-addrs=0.0.0.0:3002 --node-id=1
```

[`datanode.example.toml`](https://github.com/GreptimeTeam/greptimedb/blob/main/config/datanode.example.toml) 位于 GreptimeDB 仓库中。`-c` 选项用于选择配置文件，详见[配置](/user-guide/deployments-administration/configuration.md)。

<AnchorAlias id="选项-1" />

<AnchorAlias id="示例-1" />

<AnchorAlias id="基础基准测试" />

<AnchorAlias id="带性能分析的基准测试" />

## objbench

测量对象存储上单个文件的读写性能，见贡献者指南中的 [objbench](/contributor-guide/how-to/how-to-benchmark-region-scans.md#objbench)。

<AnchorAlias id="选项-2" />

<AnchorAlias id="scan-config-json" />

<AnchorAlias id="使用-scan-configs-执行查询集" />

<AnchorAlias id="结构化-json-结果" />

<AnchorAlias id="示例-2" />

<AnchorAlias id="默认顺序扫描" />

<AnchorAlias id="使用并行度的无序扫描" />

<AnchorAlias id="扫描-metric-engine-数据目录的-series-扫描" />

<AnchorAlias id="warmup-后开始性能分析" />

## scanbench

直接从存储层测试 Region 扫描，见贡献者指南中的 [scanbench](/contributor-guide/how-to/how-to-benchmark-region-scans.md#scanbench)。

<AnchorAlias id="选项-3" />

<AnchorAlias id="对本地-sst-进行基准测试" />

<AnchorAlias id="对对象存储中的-sst-进行基准测试" />

<AnchorAlias id="选择列和行组" />

<AnchorAlias id="预热后进行性能分析" />

## parquetbench

测试单个 GreptimeDB SST 文件的读取性能，见贡献者指南中的 [parquetbench](/contributor-guide/how-to/how-to-benchmark-region-scans.md#parquetbench)。
