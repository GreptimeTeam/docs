---
keywords: [upgrade GreptimeDB Enterprise, Helm upgrade, GreptimeDB Operator, license, Enterprise Dashboard, rollback, Metasrv maintenance mode]
description: Upgrade GreptimeDB Enterprise and the Enterprise Dashboard on Kubernetes, with checks before the upgrade, verification, and rollback.
---

# Upgrade GreptimeDB Enterprise

GreptimeDB Enterprise follows the same [upgrade procedure](/user-guide/deployments-administration/upgrade-procedure.md) as open-source GreptimeDB. This page describes the steps for an Enterprise cluster that was [installed with Helm](./installation.md). The examples use the release name and namespace `greptimedb`.

With at least two replicas of Metasrv and Frontend, the cluster continues to serve reads and writes during the rolling upgrade.

## Before you begin

1. Get the image tag of the target version from Greptime, and confirm that your [license](./installation.md#configure-the-license) covers that version. Metasrv exits at startup if the version is later than the license allows.
2. Read the [release notes](/enterprise/release-notes/release-26_05.md) of every Enterprise version after your current version, up to and including the target version.
3. Save the current values and node versions. You need them for verification and rollback:

   ```bash
   helm -n greptimedb get values greptimedb > values-before-upgrade.yaml
   ```

   ```sql
   SELECT peer_type, peer_addr, version, node_status
   FROM information_schema.cluster_info
   ORDER BY peer_type, peer_addr;
   ```

4. Back up the [metadata](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) and the [data](/enterprise/deployments-administration/backup.md).
5. Rehearse the upgrade on a test cluster that is restored from the backup. If your license is issued for a specific Kubernetes cluster, namespace, or Helm release, request a separate license for the test cluster.

## Upgrade a cluster with GreptimeDB Operator

1. Upgrade [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md) first, if the new cluster chart requires it.
2. Set `image.tag` in `greptimedb-cluster-values.yaml` to the target version:

   ```yaml
   image:
     registry: <registry>
     repository: <repository>
     tag: <new-tag>
   ```

   If you set an `image` for a single component or for a [Datanode group](./configure-datanode-groups.md), update it as well.
3. Apply the values. Use the installed chart version from `helm list` as `<chart-version>`, unless you also want to upgrade the chart. Without `--version`, Helm uses the latest release:

   ```bash
   helm repo update greptime
   helm upgrade greptimedb greptime/greptimedb-cluster \
     --version <chart-version> \
     -n greptimedb --values greptimedb-cluster-values.yaml
   ```

4. Watch the rollout. The Operator upgrades Metasrv, Datanode, Frontend, and Flownode in this order, and waits for each component to be ready before it continues:

   ```bash
   kubectl -n greptimedb get pods --watch
   kubectl -n greptimedb get greptimedbclusters.greptime.io greptimedb
   ```

   For how the Operator uses maintenance mode during the rollout, see [Upgrade a cluster with GreptimeDB Operator](/user-guide/deployments-administration/upgrade-procedure.md#upgrade-a-cluster-with-greptimedb-operator).
5. If you run [remote Compactors](./remote-compaction.md), set `compactor.image.tag` in `workers.yaml` to the same version, and upgrade that release.

## Upgrade a cluster without the Operator

Enable [Metasrv maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md#managing-maintenance-mode), upgrade the components one at a time, and disable maintenance mode after all nodes are healthy. Maintenance mode suspends Region Failover and Auto Balancing while nodes restart. For the commands and the order, see [Upgrade a cluster without the Operator](/user-guide/deployments-administration/upgrade-procedure.md#upgrade-a-cluster-without-the-operator).

## Upgrade the Enterprise Dashboard

The dashboard is a separate Helm release. Set `image.tag` in `dashboard-values.yaml` to the version that Greptime provides for the target database version, and apply it:

```bash
helm upgrade greptimedb-enterprise-dashboard \
  oci://greptime-registry.cn-hangzhou.cr.aliyuncs.com/charts/greptimedb-enterprise-dashboard \
  --version <chart-version> \
  -n greptimedb --values dashboard-values.yaml
```

The chart does not create a persistent volume. Define the managed instances in `provisionedInstances`, so that the dashboard loads them again after the Pod is replaced.

## Verify the upgrade

1. Run the `cluster_info` query again, and check that every node reports the target version.
2. Search the Metasrv log for license errors:

   ```bash
   kubectl -n greptimedb logs -l app.greptime.io/component=greptimedb-meta \
     --all-containers --tail=-1 | grep -i license
   ```

3. Check the Region leaders, queries, and writes as described in [Verify the upgrade](/user-guide/deployments-administration/upgrade-procedure.md#verify-the-upgrade).
4. Log in to the Enterprise Dashboard, and check that the cluster status and monitoring data are displayed.

## Roll back

Before you start an earlier version on the same data, confirm with Greptime that the version pair supports a downgrade. Otherwise, restore the backup taken before the upgrade.

Frontends and Flownodes must return to the earlier version before Datanodes. The Operator always updates Datanodes first, so roll back in two steps. Take the earlier images from `values-before-upgrade.yaml`.

1. Keep all other components at the new version, set the earlier image for Frontend and Flownode, and apply the values:

   ```yaml
   image:
     tag: <new-tag>
   frontend:
     podTemplate:
       main:
         image: <registry>/<repository>:<previous-tag>
   flownode:
     podTemplate:
       main:
         image: <registry>/<repository>:<previous-tag>
   ```

2. When the Frontends and Flownodes are ready, restore the earlier `image.tag` and every component and Datanode group `image` that you changed for the upgrade. Remove the Frontend and Flownode overrides if you added them only for the rollback, and apply the values again.

Run the `cluster_info` query, and check that every node reports the earlier version.

If the cluster does not start on the earlier version, follow [Roll back a cluster](/user-guide/deployments-administration/upgrade-procedure.md#cluster) to restore the metadata or the data backup.
