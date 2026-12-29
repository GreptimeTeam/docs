---
keywords: [upgrade GreptimeDB Enterprise, Helm upgrade, GreptimeDB Operator, license, Enterprise Dashboard, rollback, Metasrv maintenance mode]
description: Upgrade GreptimeDB Enterprise and the Enterprise Dashboard on Kubernetes, with checks before the upgrade, verification, and rollback.
---

# Upgrade GreptimeDB Enterprise

GreptimeDB Enterprise follows the same [upgrade procedure](/user-guide/deployments-administration/upgrade-procedure.md) as open-source GreptimeDB. This page describes the steps for an Enterprise cluster that was [installed with Helm](./installation.md). The examples use the release name and namespace `greptimedb`.

With at least two replicas of Metasrv and Frontend, the cluster stays online during the rolling upgrade. While a Datanode restarts, reads and writes to its Regions fail or wait until the Regions are open again.

## Before you begin

1. Contact Greptime for the image tag of the target version and for any [license](./installation.md#configure-the-license) update.
2. Read the release notes of every Enterprise version after your current version, up to and including the target version. They are listed under **Releases** in the Enterprise section of the sidebar, starting with [the latest](/enterprise/release-notes/release-26_05.md).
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
5. Rehearse the upgrade on a test cluster that is restored from the backup. Contact Greptime for a license for the test cluster.
6. Configure clients to retry failed requests with backoff.

<AnchorAlias id="upgrade-cluster-with-greptimedb-operator" />

## Upgrade a cluster with GreptimeDB Operator

1. Upgrade [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md) first, if the new cluster chart requires it.
2. Set `image.tag` in `greptimedb-cluster-values.yaml` to the target version:

   ```yaml
   image:
     registry: <registry>
     repository: <repository>
     tag: <new-tag>
   ```

   If you set an `image` for a single component for a [Datanode group](./configure-datanode-groups.md), or for a [Frontend group](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md), update it as well.
3. If [GC](/user-guide/deployments-administration/manage-data/gc.md) is enabled, turn on [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md#managing-maintenance-mode), so that GC does not run while Metasrv and Datanodes have different versions. Then apply the values. Use the installed chart version from `helm list` as `<chart-version>`, unless you also want to upgrade the chart. Without `--version`, Helm uses the latest release:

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

   If Region failover is enabled, the Operator turns on maintenance mode while Datanodes restart, and turns it off after all Datanodes are upgraded. Without Region failover, turn off the maintenance mode that you enabled in step 3 yourself after the rollout.
5. If you run [remote Compactors](./remote-compaction.md), set `compactor.image.tag` in `workers.yaml` to the same version, and upgrade that release.

<AnchorAlias id="upgrading-cluster-without-greptimedb-operator" />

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
2. Check the Region leaders, queries, and writes as described in [Verify the upgrade](/user-guide/deployments-administration/upgrade-procedure.md#verify-the-upgrade).
3. Log in to the Enterprise Dashboard, and check that the cluster status and monitoring data are displayed.

## Roll back

Before you start an earlier version on the same data, confirm with Greptime that the version pair supports a downgrade. Otherwise, restore the backup taken before the upgrade.

Return the components to the earlier version in the reverse order of the upgrade: Flownode and Frontend, Datanode, and then Metasrv. In another order, requests can fail until the rollback is complete. The Operator always updates the components in the upgrade order, so roll back in three steps. Take the earlier images from `values-before-upgrade.yaml`. If [GC](/user-guide/deployments-administration/manage-data/gc.md) is enabled, turn on [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md#managing-maintenance-mode) before each step, because the Operator can turn it off after it updates the Datanodes. Turn it off after step 3.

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

   If you use Frontend groups, set the image in every group instead of `frontend`. A group without its own image uses `image.tag`:

   ```yaml
   frontendGroups:
     - name: read
       template:
         main:
           image: <registry>/<repository>:<previous-tag>
   ```

2. When the Frontends and Flownodes are ready, set the earlier image for `datanode.podTemplate.main.image`, or for `template.main.image` in every entry of `datanodeGroups`, and apply the values.

3. When the Datanodes are ready, restore the earlier `image.tag` and every component `image` recorded in `values-before-upgrade.yaml`. Remove the overrides if you added them only for the rollback, and apply the values again. The Operator then changes Metasrv.

Run the `cluster_info` query, and check that every node reports the earlier version.

If the cluster does not start on the earlier version, follow [Roll back a cluster](/user-guide/deployments-administration/upgrade-procedure.md#cluster) to restore the metadata or the data backup.
