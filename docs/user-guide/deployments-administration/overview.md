---
keywords: [deployment, administration, Kubernetes, configuration, monitoring, disaster recovery, performance tuning, upgrade]
description: Running GreptimeDB on your own infrastructure — deployment, configuration, day-to-day operations, durability, and performance tuning.
---

# Deploy & Operate

<AnchorAlias id="self-managed-greptimedb-deployment" />
<AnchorAlias id="greptimedb-architecture" />

<AnchorAlias id="deployments--administration" />

This section covers running GreptimeDB on your own infrastructure. Start with [Architecture](/user-guide/concepts/architecture.md) to see which components you will deploy and operate.

<AnchorAlias id="configuration-and-deployment" />

## Deploy

- [Production Deployment](./production-deployment.md) — topology, a complete Helm example, failure behavior, and the go-live checklist.
- [Configuration](configuration.md) — protocol, storage, and runtime settings to review before the first deployment.
- [Deploy on Kubernetes](./deploy-on-kubernetes/overview.md) — deployment through the GreptimeDB Operator.
- [Capacity Planning](./capacity-plan.md) — sizing compute, memory, and local cache for the expected ingestion rate and query mix.
- [Authentication](./authentication/overview.md) — not enabled by default.
- [Security](./security.md) — TLS, exposed ports, and tenant isolation.
- [Run on Android](run-on-android.md) — for edge deployments on Android devices.

<AnchorAlias id="component-management" />
<AnchorAlias id="monitoring" />

## Operate

- [Monitoring](./monitoring/overview.md) — cluster health and performance through metrics, tracing, and runtime information.
- [Table and Region Operations](./manage-data/overview.md) — table operations, sharding, Region migration and failover, repartition, compaction, and garbage collection.
- [Metadata Storage](./manage-metadata/overview.md) — the metadata backend the cluster depends on.
- [Maintenance](./maintenance/maintenance-mode.md) — maintenance mode, recovery mode, table reconciliation, and sequence management.
- [Upgrade](./upgrade.md) — version compatibility and breaking changes, and the [upgrade procedure](./upgrade-procedure.md).
- [Alert Rules](./monitoring/alerts.md) — Prometheus alert rules with thresholds and first checks.
- [Troubleshooting](./troubleshooting.md) — checks and fixes by symptom and error message.

<AnchorAlias id="disaster-recovery" />

## Durability and recovery

- [Write-Ahead Logging (WAL)](./wal/overview.md) — the WAL options, including [Remote WAL](./wal/remote-wal/configuration.md) on Kafka. For the WALs that cluster failover supports, see [Region Failover](./manage-data/region-failover.md).
- [Disaster Recovery](./disaster-recovery/overview.md) — backup, restore, and cross-region options.

<AnchorAlias id="data-management-and-performance" />

## Performance

- [Performance Tuning](./performance-tuning/performance-tuning-tips.md) — cache, query, and ingestion settings to adjust from runtime evidence.
- [Design Table Schema](./performance-tuning/design-table.md) — primary keys, indexes, append-only mode, and partitioning.
