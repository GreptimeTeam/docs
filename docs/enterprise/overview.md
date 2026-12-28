---
keywords: [enterprise, features, on-premises, BYOC, cloud, edge, IoT, observability, LDAP, audit logging]
description: Overview of GreptimeDB Enterprise deployment options and features for security, availability, operations, and workload management.
---

# Enterprise

GreptimeDB Enterprise includes everything in the [open-source database](/user-guide/overview.md) and adds access control, workload isolation, automated operations, and failover for organizations that run GreptimeDB at scale. Applications, collectors, and queries written for the open-source edition work without changes.

## Deployment options

- **On-premises**: GreptimeDB runs in your data center or private cloud and is operated by your team, with technical support and upgrade plans from Greptime.
- **Bring Your Own Cloud (BYOC)**: GreptimeDB runs in your cloud account and is operated by the Greptime team.
- **Fully managed dedicated cloud**: the Greptime team sets up and runs a dedicated environment for you. To request one, [contact us](https://greptime.com/contactus).
- **[Edge-cloud integration](https://greptime.com/product/carcloud)**: GreptimeDB Edge stores and queries data on devices such as vehicles and synchronizes it to the cloud.

With on-premises and BYOC deployments, the data stays in your own environment.

For licensing and support, see [Pricing](https://greptime.com/pricing) or [contact us](https://greptime.com/contactus).

<AnchorAlias id="features" />

## Compare open source and Enterprise

| Capability | Open source | Enterprise adds |
| --- | --- | --- |
| Ingestion | All [protocols](/user-guide/protocols/overview.md), with automatic table creation | [Bulk ingestion](./release-notes/release-25_11.md#initial-release-of-bulk-ingestion) for Prometheus Remote Write, up to 5x faster in Greptime's internal tests, with no client change; per-database [ingestion rate limits](./ingestion-rate-limit.md) |
| Region balancing and splitting | [Table sharding](/user-guide/deployments-administration/manage-data/table-sharding.md), [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md), and [Repartition](/user-guide/deployments-administration/manage-data/repartition.md) by command | [Region Balancer](./autopilot/region-balancer.md) and [Auto Repartition](./autopilot/auto-repartition.md), which act on observed load |
| Workload isolation | Separate [Frontend groups](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md) for reads and writes | [Read replicas](./read-replicas/overview.md) and [Datanode groups](./deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md) for heavy queries; [zone-aware Region placement](./deployments-administration/env-affinity-region-placement.md) |
| Compaction | Automatic and [manual compaction](/user-guide/deployments-administration/manage-data/compaction.md) | [Scheduled compaction](./deployments-administration/scheduled-compaction.md) and [remote compaction](./deployments-administration/deploy-on-kubernetes/remote-compaction.md) on separate nodes |
| WAL | [Local WAL and Kafka Remote WAL](/user-guide/deployments-administration/wal/overview.md); [object store WAL](/user-guide/deployments-administration/wal/object-store-wal.md) for standalone (experimental) | [Object store WAL](./deployments-administration/object-store-wal.md) for clusters (preview) |
| Disaster recovery | [Region Failover, cross-region clusters, backup and restore](/user-guide/deployments-administration/disaster-recovery/overview.md) | [Active-active failover](./deployments-administration/disaster-recovery/overview.md): two nodes back each other up, for small and medium-sized or edge deployments that don't need a distributed cluster; [standalone leader-follower](./deployments-administration/standalone-follower.md) with automatic promotion |
| Authentication | [Username and password](/user-guide/deployments-administration/authentication/overview.md), TLS | [LDAP](./deployments-administration/authentication.md) and [SSO with Okta](./deployments-administration/sso.md) |
| Authorization | Read-only, write-only, or read-write [permission per user](/user-guide/deployments-administration/authentication/static.md#permission-modes) | [RBAC and ACLs](./user.md) for databases and tables, with a user management API |
| Audit and protection | [Slow query log](/user-guide/deployments-administration/monitoring/slow-query.md) | [Audit logging](./deployments-administration/monitoring/audit-logging.md), [Query Guard](./deployments-administration/query-guard.md) against destructive statements, and [soft-drop tables](./soft-drop.md) (experimental) that can be restored |
| Alerting | [vmalert](/user-guide/integrations/vmalert.md) and [Grafana](/user-guide/integrations/grafana.md) | [Triggers](./trigger.md), which evaluate SQL rules in the database and send Alertmanager-compatible webhooks |
| Console | [Dashboard](/getting-started/installation/greptimedb-dashboard.md) for queries and data | [Management Console](./console-ui.md) with cluster and Region management, [continuous profiling](./console-ui/continuous-profiling.md), and [resource alerts](./console-ui/webhook-triggers.md); **Greptime Onset** (preview), an agent in the console for operations and root cause analysis |
| Open table formats | [Parquet export](/reference/sql/copy.md) and [external tables](/user-guide/query-data/query-external-data.md) | [Iceberg REST catalog](./iceberg.md) (early preview), so that Spark, Trino, DuckDB, and pyiceberg read GreptimeDB tables from object storage |

## Release Notes

- [26.05](./release-notes/release-26_05.md)
- [25.11](./release-notes/release-25_11.md)
- [25.05](./release-notes/release-25_05.md)
- [24.11](./release-notes/release-24_11.md)
