---
keywords: [Configuration, Noop WAL, GreptimeDB Datanode, GreptimeDB, cluster mode]
description: This section describes how to configure the Noop WAL for GreptimeDB Datanode component in cluster mode.
---
# Noop WAL

Noop WAL is a special WAL provider for emergency situations when the configured WAL provider becomes temporarily unavailable. It does not store any WAL data.

## Availability

Noop WAL is **only available in cluster mode**, not in standalone mode.

Do not use it in a cluster that uses the [object store WAL](/enterprise/deployments-administration/object-store-wal.md). Regions then open without replaying the WAL, and acknowledged writes that were not flushed can be lost.

## Use Cases

- **Temporary WAL Unavailability**: When Kafka or the local WAL is temporarily unavailable, switch the Datanode to Noop WAL to keep the cluster running. If the cluster uses the object store WAL, restore access to the object store instead.
- **Testing and Development**: Useful for testing scenarios where WAL persistence is not required.

## Data Loss Warning

**When using Noop WAL, all unflushed data will be lost when the Datanode is shutdown or restarted.** Only use this provider temporarily when the normal WAL provider is unavailable. Not recommended for production use except in emergency situations.

When a Datanode switches to Noop WAL, its Regions open without replaying the existing WAL. Acknowledged writes that were not flushed before the switch are missing from query results until you switch the Datanode back to the original WAL provider. Keep the data of the original WAL until then.

## Configuration

To configure Noop WAL for a Datanode in a cluster that does not use the object store WAL:

```toml
[wal]
provider = "noop"
```

In a GreptimeDB cluster, WAL configuration has two parts:

- **Metasrv** - Generates WAL metadata for new regions. Should be set to `raft_engine` or `kafka`.
- **Datanode** - Reads and writes WAL data. Configure as `noop` when Kafka or the local WAL is unavailable.

Note: Noop WAL can only be configured on Datanode, not on Metasrv. When using Noop WAL on Datanode, Metasrv continues using its configured WAL provider.

## Best Practices

- Flush regions regularly using `admin flush_table()` or `admin flush_region()` to minimize data loss.
- Switch back to the normal WAL provider as soon as it becomes available.
