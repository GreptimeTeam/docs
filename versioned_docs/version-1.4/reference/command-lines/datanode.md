---
keywords: [GreptimeDB datanode, command-line interface, datanode configuration, datanode startup, datanode options, datanode examples]
description: Command-line options and examples for starting and inspecting GreptimeDB datanode instances.
---

# Datanode

The `greptime datanode` command provides subcommands for managing and benchmarking datanode instances.

## start

Start the datanode service.

### Options

Print the options supported by the current binary:

```
greptime datanode start --help
```

| Option                                | Description                                                                                                                                                                                                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-c`/`--config-file <CONFIG_FILE>`    | The configuration file for datanode                                                                                                                                                                                                                                           |
| `--strict` | Reject unknown TOML configuration keys at startup. By default, the server logs these keys at the `ERROR` level and ignores them. |
| `--data-home <DATA_HOME>`             | Database storage root directory                                                                                                                                                                                                                                               |
| `--env-prefix <ENV_PREFIX>`           | The prefix of environment variables, default is `GREPTIMEDB_DATANODE`                                                                                                                                                                                                         |
| `--http-addr <HTTP_ADDR>`             | HTTP server address                                                                                                                                                                                                                                                           |
| `--http-timeout <HTTP_TIMEOUT>`       | HTTP request timeout in seconds                                                                                                                                                                                                                                               |
| `--log-dir <LOG_DIR>`                 | Log directory                                                                                                                                                                                                                                                                 |
| `--log-level <LOG_LEVEL>`             | Log level                                                                                                                                                                                                                                                                     |
| `--metasrv-addrs <METASRV_ADDRS>...`  | Metasrv address list                                                                                                                                                                                                                                                          |
| `--node-id <NODE_ID>`                 | The datanode ID                                                                                                                                                                                                                                                               |
| `--grpc-bind-addr <GRPC_BIND_ADDR>`     | The address to bind the gRPC server                                                                                                                                                                                                                                           |
| `--grpc-server-addr <GRPC_SERVER_ADDR>` | The address advertised to the metasrv, and used for connections from outside the host. If left empty or unset, the server will automatically use the IP address of the first network interface on the host, with the same port number as the one specified in `grpc_bind_addr` |
| `--wal-dir <WAL_DIR>`                 | Overrides the WAL directory when using the Raft Engine WAL backend                                                                                                                                                                                                            |

All the `addr` options are in the form of `ip:port`.

### Examples

#### Start service with configurations

Start a Datanode instance from a configuration file:

```sh
greptime datanode start -c config/datanode.example.toml
```

Start a Datanode instance and specify its gRPC address, Metasrv address, and node ID on the command line:

```sh
greptime datanode start --grpc-bind-addr=0.0.0.0:4001 --metasrv-addrs=0.0.0.0:3002 --node-id=1
```

The [`datanode.example.toml`](https://github.com/GreptimeTeam/greptimedb/blob/main/config/datanode.example.toml) file is in the GreptimeDB repository. The `-c` option selects the configuration file; see [Configuration](/user-guide/deployments-administration/configuration.md) for details.

<AnchorAlias id="options-1" />

<AnchorAlias id="examples-1" />

<AnchorAlias id="basic-benchmark" />

<AnchorAlias id="benchmark-with-profiling" />

## objbench

Measures read and write performance for one file on object storage. See [objbench](/contributor-guide/how-to/how-to-benchmark-region-scans.md#objbench) in the contributor guide.

<AnchorAlias id="options-2" />

<AnchorAlias id="scan-config-json" />

<AnchorAlias id="query-suites-with-scan-configs" />

<AnchorAlias id="structured-json-results" />

<AnchorAlias id="examples-2" />

<AnchorAlias id="default-sequential-scan" />

<AnchorAlias id="unordered-scan-with-parallelism" />

<AnchorAlias id="series-scan-on-metric-engine-data-directory" />

<AnchorAlias id="profile-after-warmup-iteration" />

## scanbench

Benchmarks region scans directly from storage. See [scanbench](/contributor-guide/how-to/how-to-benchmark-region-scans.md#scanbench) in the contributor guide.

<AnchorAlias id="options-3" />

<AnchorAlias id="benchmark-a-local-sst" />

<AnchorAlias id="benchmark-an-sst-in-object-storage" />

<AnchorAlias id="select-columns-and-row-groups" />

<AnchorAlias id="profile-after-a-warmup-iteration" />

## parquetbench

Benchmarks reads from one GreptimeDB SST file. See [parquetbench](/contributor-guide/how-to/how-to-benchmark-region-scans.md#parquetbench) in the contributor guide.
