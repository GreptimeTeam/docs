---
keywords: [architecture, key components, user requests, data processing, database components]
description: Overview of GreptimeDB's architecture, key components, and how they interact to process user requests.
---

# Contributor Guide

This guide explains the internal design of GreptimeDB for contributors. Start with [Getting Started](/contributor-guide/getting-started.md) to build and run it from source. Submission requirements, including the CLA, license headers, formatting, and the checks a pull request must pass, are maintained in the source repository's [CONTRIBUTING.md](https://github.com/GreptimeTeam/greptimedb/blob/main/CONTRIBUTING.md).

## Architecture

For the architecture and components of GreptimeDB, please see the [Architecture](/user-guide/concepts/architecture.md) document in the user guide.

For more details on each component, see the following guides:

- [frontend][1]
- [datanode][2]
- [metasrv][3]
- [flownode][4]

[1]: /contributor-guide/frontend/overview.md
[2]: /contributor-guide/datanode/overview.md
[3]: /contributor-guide/metasrv/overview.md
[4]: /contributor-guide/flownode/overview.md

## Find the code

The source is a Cargo workspace. The following table lists the crates to read first for each area:

| Area | Crates under `src/` |
| --- | --- |
| Protocol servers and request handlers | [`servers`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/servers), [`frontend`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/frontend) |
| Statement execution, writes, and DDL entry points | [`operator`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/operator) |
| Query planning, optimization, and distributed execution | [`query`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/query), [`promql`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/promql) |
| Partition rules and Region pruning | [`partition`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/partition) |
| Region server and the Region engine interface | [`datanode`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/datanode), [`store-api`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/store-api) |
| Storage engines | [`mito2`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/mito2), [`metric-engine`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/metric-engine), [`file-engine`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/file-engine) |
| Indexes and their file container | [`index`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/index), [`puffin`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/puffin) |
| WAL | [`log-store`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/log-store) |
| Cluster management, Region placement, and failover | [`meta-srv`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/meta-srv) |
| Metadata keys, DDL procedures, and the procedure framework | [`common/meta`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/common/meta), [`common/procedure`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/common/procedure) |
| Continuous aggregation | [`flow`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/flow) |
| Pipeline parsing and transformation | [`pipeline`](https://github.com/GreptimeTeam/greptimedb/tree/main/src/pipeline) |

Design proposals are kept in [`docs/rfcs`](https://github.com/GreptimeTeam/greptimedb/tree/main/docs/rfcs). An RFC records the design at the time it was accepted, so check the code for the present behavior.

## Invariants to preserve

Changes in these areas need tests that cover the invariant:

- **Write order**: a mutation is appended to the WAL before it is applied to the memtable. WAL entries become obsolete only after the manifest edit that records the flushed SST files is durable. See [Write-Ahead Logging](/contributor-guide/datanode/wal.md).
- **Immutable files**: SST files are never modified in place. Flush and compaction write new files and publish them through a manifest edit.
- **Safe pruning**: Region, file, row-group, and index pruning may keep data that does not match, but must never drop data that could match.
- **Metadata changes**: in a cluster, multi-step changes such as DDL and Region migration run as persisted procedures, so that each step can be retried after a Metasrv restart.
- **Compatibility**: a new release must read the metadata, WAL records, and SST files written by older releases, and exchange RPC messages with them during a rolling upgrade. See [Tests](/contributor-guide/tests/overview.md) for the compatibility suite.

## Debug a running instance

- [Trace requests across nodes](/contributor-guide/how-to/how-to-trace-greptimedb.md)
- [Change the log level at runtime](https://github.com/GreptimeTeam/greptimedb/blob/main/docs/how-to/how-to-change-log-level-on-the-fly.md)
- [Profile CPU](https://github.com/GreptimeTeam/greptimedb/blob/main/docs/how-to/how-to-profile-cpu.md) and [profile memory](https://github.com/GreptimeTeam/greptimedb/blob/main/docs/how-to/how-to-profile-memory.md)
- [Inspect async tasks with tokio-console](/contributor-guide/how-to/how-to-use-tokio-console.md)
- [Read the scan metrics in `EXPLAIN ANALYZE VERBOSE`](/contributor-guide/datanode/scan-metrics.md) and [benchmark Region scans](/contributor-guide/how-to/how-to-benchmark-region-scans.md)

## Additional reference

[DeepWiki](https://deepwiki.com/GreptimeTeam/greptimedb) provides an automatically generated walkthrough of the GreptimeDB repository. It can help when exploring an unfamiliar area, but it is a secondary reference: verify version-sensitive behavior against the source code.
