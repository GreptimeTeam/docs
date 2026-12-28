---
title: "GreptimeDB Command Line Overview"
keywords: [GreptimeDB CLI, command-line interface, installation, starting services, upgrading versions, command line tools, CLI reference]
description: Describes the GreptimeDB command-line interface, including installation, service subcommands, global options, and configuration.
---

# Overview

The `greptime` binary starts GreptimeDB services and provides administrative utilities. Service subcommands accept configuration files and command-line options.

## Install the Greptime CLI

The Greptime CLI is bundled with the GreptimeDB binary.

If you start GreptimeDB using the binary file as described in the [installing GreptimeDB](/getting-started/installation/overview.md) documentation,
you can execute the `./greptime` command from within the GreptimeDB directory.
For convenience, if you prefer to run commands using `greptime` instead of `./greptime`,
consider moving the CLI binary to your system's `bin` directory or adding the binary's path to your `PATH` environment variable.

If you deployed GreptimeDB in Kubernetes, you can access the greptime command line through the frontend pod. Use the following command to enter the pod:

```sh
kubectl exec -it <greptimedb-frontend-pod> -n <namespace> -- /bin/bash
```

Once inside the pod, you can run `greptime help` to see all available commands.


## CLI Options

The `help` command lists all available commands and options of `greptime`.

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

### Global options

| Option                    | Description                                                |
| ------------------------- | ---------------------------------------------------------- |
| `-h`/`--help`             | Print help information                                     |
| `-V`/`--version`          | Print version information                                  |
| `--log-dir <LOG_DIR>`     | The logging directory, default is `./greptimedb_data/logs` |
| `--log-level <LOG_LEVEL>` | The logging level, default is `info`                       |
| `--strict`                | Reject unknown configuration keys in the TOML file. By default, unknown keys are logged and the default values are used |

### Subcommands 
- [Metasrv](/reference/command-lines/metasrv.md)
- [Datanode](/reference/command-lines/datanode.md)
- [Flownode](/reference/command-lines/flownode.md)
- [Frontend](/reference/command-lines/frontend.md)
- [Standalone](/reference/command-lines/standalone.md)
- [Data export and import (`cli data`)](/reference/command-lines/utilities/data.md)
- [Metadata management (`cli meta`)](/reference/command-lines/utilities/metadata.md)
- [User credentials (`user`)](/user-guide/deployments-administration/authentication/static.md#generating-password-verifiers)

### Upgrade GreptimeDB version

Please refer to [the upgrade steps](/user-guide/deployments-administration/upgrade.md)
