---
keywords: [authentication, deployment, monitoring, Kubernetes, GreptimeDB Enterprise]
description: Comprehensive deployment guide for GreptimeDB Enterprise, covering authentication options, Kubernetes deployment procedures, and operational monitoring setup.
---

# Deployments & Administration

GreptimeDB Enterprise supports everything in the open-source [Deployments & Administration](/user-guide/deployments-administration/overview.md) guides. The pages in this section cover the capabilities that Enterprise adds.

<AnchorAlias id="configuration-and-deployment" />

## Install and upgrade

- [Deploy GreptimeDB Enterprise on Kubernetes](./deploy-on-kubernetes/overview.md): obtain the image, configure the license, and start a cluster with Helm.
- [Upgrade GreptimeDB Enterprise](./deploy-on-kubernetes/upgrade.md): check compatibility, upgrade the cluster and the Enterprise Dashboard, and roll back.
- [Standalone Leader-Follower Mode](./standalone-follower.md): run standalone nodes with leader election, automatic promotion, and optional follower reads.

## Storage and workload placement

- [Datanode Groups](./deploy-on-kubernetes/configure-datanode-groups.md): run different workloads on separate Datanodes.
- [Environment Affinity for Region Placement](./env-affinity-region-placement.md): place the Regions of new tables in the availability zone of the Frontend that creates them.
- [Compactors on Kubernetes](./deploy-on-kubernetes/remote-compaction.md): run Region compaction on dedicated nodes.
- [Cache Server on Kubernetes](./deploy-on-kubernetes/cache-server.md): deploy Enterprise Cache Servers and enable remote cache clients on Datanodes or Frontends.
- [Scheduled Compaction](./scheduled-compaction.md): compact Regions in a fixed maintenance window.
- [Object Store WAL for Clusters](./object-store-wal.md) (preview): store the WAL of a cluster in an object store. See also its [alerts and runbooks](./object-store-wal-runbooks.md).

## Security

- [LDAP Authentication](./authentication.md): authenticate database users against an LDAP directory.
- [SSO Authentication](./sso.md): configure Okta login, database users, and access permissions.
- [Map Okta Groups to GreptimeDB Roles](./okta-role-mapping.md): grant database permissions based on Okta group membership.
- [Query Guard](./query-guard.md): reject destructive statements such as `DROP TABLE` and `TRUNCATE TABLE`.
- [Audit Logging](./monitoring/audit-logging.md): record the statements that users execute.

## Monitoring

- [Monitoring](./monitoring/overview.md): check the database status, and monitor Enterprise metrics and logs.

<AnchorAlias id="disaster-recovery" />

## Backup and disaster recovery

- [Backup](./backup.md): back up metadata and databases.
- [Disaster Recovery](./disaster-recovery/overview.md): choose a recovery solution, including active-active failover for small and medium-sized or edge deployments.
