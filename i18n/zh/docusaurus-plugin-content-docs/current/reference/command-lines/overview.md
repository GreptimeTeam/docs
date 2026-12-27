---
title: "GreptimeDB 命令行概述"
keywords: [命令行工具, 安装 Greptime, 启动服务, 配置示例, 升级版本]
description: 介绍 Greptime 命令行工具的安装、使用方法，包括全局选项、各子命令选项、配置示例、升级 GreptimeDB 版本等内容。
---

# 概述

`greptime` 二进制文件用于启动 GreptimeDB 服务和执行管理工具。各服务子命令可以使用配置文件和命令行选项。

## 安装命令行工具

Greptime 命令行工具与 GreptimeDB 二进制文件捆绑在一起。

如果你按照[快速安装 GreptimeDB](/getting-started/installation/overview.md)文档中所述使用二进制文件启动的  GreptimeDB，可以在 GreptimeDB 的当前目录中执行 `./greptime` 命令。
为了方便起见，如果你希望使用 `greptime` 而不是 `./greptime` 来运行命令，
可以将命令行工具的二进制文件移动到系统的 `bin` 目录，或者将二进制文件的路径添加到 `PATH` 环境变量中。

如果你是在 Kubernetes 中部署的 GreptimeDB，可以通过 frontend pod 访问 greptime 命令行工具。使用以下命令进入 pod：

```sh
kubectl exec -it <greptimedb-frontend-pod> -n <namespace> -- /bin/bash
```

进入 pod 后，可以运行 `greptime help` 查看所有可用命令。

## 选项

`help` 命令列出了 `greptime` 所有可用的命令和选项。

```sh
$ greptime help
Usage: greptime [OPTIONS] <COMMAND>

Commands:
  datanode    Start datanode service
  flownode    Start flownode service
  frontend    Start frontend service
  metasrv     Start metasrv service
  standalone  Start service in standalone mode
  cli         Execute the cli tools
  user        Manage user credentials
  help        Print this message or the help of the given subcommand(s)

Options:
      --log-dir <LOG_DIR>
      --log-level <LOG_LEVEL>
      --strict                 Reject unknown configuration keys in the TOML file instead of logging them and keeping the default values
  -h, --help                   Print help
  -V, --version                Print version
```

### 全局选项

| Option                    | Description                               |
| ------------------------- | ----------------------------------------- |
| `-h`/`--help`             | 打印帮助信息                              |
| `-V`/`--version`          | 打印版本信息                              |
| `--log-dir <LOG_DIR>`     | 日志目录，默认是 `./greptimedb_data/logs` |
| `--log-level <LOG_LEVEL>` | 日志级别，默认是 `info`                   |
| `--strict`                | 拒绝 TOML 配置文件中的未知配置项。默认情况下，未知配置项仅记录日志，并使用默认值 |

### 子命令 
- [Metasrv](/reference/command-lines/metasrv.md)
- [Datanode](/reference/command-lines/datanode.md)
- [Flownode](/reference/command-lines/flownode.md)
- [Frontend](/reference/command-lines/frontend.md)
- [Standalone](/reference/command-lines/standalone.md)
- [数据导出和导入（`cli data`）](/reference/command-lines/utilities/data.md)
- [元数据管理（`cli meta`）](/reference/command-lines/utilities/metadata.md)
- [用户凭据（`user`）](/user-guide/deployments-administration/authentication/static.md#生成密码-verifier)

### 升级 GreptimeDB 版本

请参考具体的[升级步骤](/user-guide/deployments-administration/upgrade.md)
