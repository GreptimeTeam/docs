---
keywords: [upgrade procedure, standalone upgrade, cluster upgrade, rolling upgrade, rollback, Helm upgrade, backup]
description: Step-by-step procedure to upgrade open-source GreptimeDB standalone instances and clusters, including backup, compatibility checks, commands, order, verification, and rollback.
---

# Upgrade Procedure

This page describes how to upgrade a standalone instance or a cluster. With at least two replicas of Metasrv and Frontend, a cluster stays online during a rolling upgrade. While a Datanode restarts, reads and writes to its Regions fail or wait until the Regions are open again, so configure clients to retry.

## Before you begin

1. **Check compatibility.** Read [Upgrade](/user-guide/deployments-administration/upgrade.md) for every version after your current version, up to and including the target version. Complete the [upgrade checklist](/user-guide/deployments-administration/upgrade.md#upgrade-checklist), and update configuration files, queries, and clients that a breaking change affects.
2. **Record the current state.** You need these values for verification and rollback:

   ```sql
   SELECT version();
   SHOW DATABASES;
   ```

   ```bash
   helm -n greptimedb list
   helm -n greptimedb get values mycluster > values-before-upgrade.yaml
   ```

   For a few important tables, also record the row count of a fixed past time range.
3. **Back up.** A rollback depends on this backup:
   - Cluster: take a [metadata snapshot](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) and a [data backup](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md).
   - Standalone: stop the instance and copy the data home, or take a snapshot of the volume. See [Upgrade standalone](#upgrade-standalone).
4. **Rehearse.** Upgrade a copy that is restored from the backup, and run your main queries on it.
5. Configure clients to retry failed requests with backoff.

## Upgrade standalone

A standalone instance is unavailable while it restarts.

### Binary or Docker

1. Stop the writers, and then stop GreptimeDB with `SIGTERM`, for example with `systemctl stop` or `docker stop`.
2. Copy the data home while the instance is stopped. If data files are in object storage, the data home contains the metadata and the WAL. Copy both the data home and the bucket prefix.

   ```bash
   cp -a /var/lib/greptimedb /backup/greptimedb-before-upgrade
   ```

3. Replace the binary or the image tag, and start the new version with the same data home and configuration file:

   ```bash
   greptime standalone start --config-file /etc/greptimedb/standalone.toml
   ```

4. [Verify the upgrade](#verify-the-upgrade), and resume the writers.

### Helm

Take a snapshot of the volume, set `image.tag` in `standalone-values.yaml` to the target version, and apply it. `<chart-version>` is the installed chart version, which `helm list` shows. Without `--version`, Helm also upgrades the chart to the latest release:

```bash
helm upgrade greptimedb greptime/greptimedb-standalone \
  --version <chart-version> \
  --namespace greptimedb --values standalone-values.yaml
kubectl -n greptimedb get pods --watch
```

## Upgrade a cluster with GreptimeDB Operator

1. Upgrade [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md) first, if the new cluster chart requires it.
2. Set `image.tag` in `values.yaml` to the target version. If you set an `image` for a single component or a [Frontend group](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md), update it as well. Remove configuration options that the target version no longer supports.
3. Compare the rendered resource with the running one. Use the installed chart version from `helm list` as `<chart-version>`, unless you also want to upgrade the chart. Without `--version`, Helm uses the latest release:

   ```bash
   helm repo update
   helm template mycluster greptime/greptimedb-cluster \
     --version <chart-version> \
     --namespace greptimedb --values values.yaml \
     | kubectl diff -f -
   ```

4. If [GC](/user-guide/deployments-administration/manage-data/gc.md) is enabled, turn on [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md#managing-maintenance-mode), so that GC does not run while Metasrv and Datanodes have different versions. Then apply the values:

   ```bash
   helm upgrade mycluster greptime/greptimedb-cluster \
     --version <chart-version> \
     --namespace greptimedb --values values.yaml
   ```

5. Watch the rollout. The Operator upgrades Metasrv, Datanode, Frontend, and Flownode in this order, and waits for each component to be ready before it continues:

   ```bash
   kubectl -n greptimedb get pods --watch
   kubectl -n greptimedb get greptimedbclusters.greptime.io mycluster
   ```

   If Region failover is enabled, the Operator turns on maintenance mode while Datanodes restart, and turns it off after all Datanodes are upgraded. Without Region failover, turn off the maintenance mode that you enabled in step 4 yourself after the rollout.

6. When the cluster is `Running` again, [verify the upgrade](#verify-the-upgrade).

## Upgrade a cluster without the Operator

Upgrade one process at a time. Wait until `/health` returns `200` and the node appears in `information_schema.cluster_info` before you continue with the next one.

1. Enable [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md) on the Metasrv leader. It prevents Region failover while Datanodes restart:

   ```bash
   curl -X POST 'http://<metasrv-leader>:4000/admin/maintenance/enable'
   curl 'http://<metasrv-leader>:4000/admin/maintenance/status'
   ```

   If the response is HTTP `503` with the message `The requested meta node is not leader`, send the request to another Metasrv.
2. Upgrade the Metasrv nodes.
3. Upgrade the Datanodes.
4. Upgrade the Frontends.
5. Upgrade the Flownodes.
6. Check that every node runs the target version, as described in the next section, and disable maintenance mode on the leader:

   ```bash
   curl -X POST 'http://<metasrv-leader>:4000/admin/maintenance/disable'
   ```

## Verify the upgrade

1. Check the version of every node. For standalone, run `SELECT version();`.

   ```sql
   SELECT peer_type, peer_hostname, peer_addr, version, active_time
   FROM information_schema.cluster_info
   ORDER BY peer_type, peer_addr;
   ```

   Stopped Frontends and Flownodes stay in the table for up to 24 hours, so Pods replaced by the upgrade can still appear with the earlier version. Check only the nodes that are running. On Kubernetes, compare `peer_hostname` with the current Pods, or list their images:

   ```bash
   kubectl -n greptimedb get pods \
     -o custom-columns='NAME:.metadata.name,IMAGE:.spec.containers[0].image'
   ```

2. Check that every Region has a leader. The query returns no rows in a healthy cluster:

   ```sql
   SELECT region_id, peer_id, status
   FROM information_schema.region_peers
   WHERE is_leader = 'Yes' AND (peer_id IS NULL OR status != 'ALIVE');
   ```

3. Compare the recorded row counts, run your main queries, and write and read a test row.
4. Check that ingestion rate, error rate, and latency are back to the values before the upgrade, and that no [alert](/user-guide/deployments-administration/monitoring/alerts.md) fires.

Keep the backup until the new version has run for a full business cycle.

## Roll back

The new version can write metadata and data files that an earlier version cannot read. Before you start an earlier version on the same data, check the release notes and the [version-specific changes](/user-guide/deployments-administration/upgrade.md#breaking-changes-by-version) for that version pair. If they do not cover the downgrade, restore the backup taken before the upgrade.

### Standalone

1. Stop the applications and collectors that write to the instance. Data written after the upgrade is not in the backup. If you need it, export it with [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md) while the instance is still running.
2. Stop the instance.
3. Restore the copied data home, or the volume snapshot, to a new directory or volume. If data files are in object storage, restore the copied bucket prefix as well.
4. Start the earlier version on the restored data, and import the exported data.

### Cluster

Roll back in the reverse order: Flownodes, Frontends, Datanodes, and then Metasrv. A new Frontend on an old Datanode can send requests that the Datanode does not support.

The Operator always updates the components in the upgrade order. Roll back in three steps to reverse it. If [GC](/user-guide/deployments-administration/manage-data/gc.md) is enabled, turn on [maintenance mode](/user-guide/deployments-administration/maintenance/maintenance-mode.md#managing-maintenance-mode) before each step, because the Operator can turn it off after it updates the Datanodes. Turn it off after step 3.

1. Keep `image.tag` at the new version, set the earlier image for Frontend and Flownode, and apply the values:

   ```yaml
   image:
     tag: "<new-version>"
   frontend:
     podTemplate:
       main:
         image: docker.io/greptime/greptimedb:<previous-version>
   flownode:
     podTemplate:
       main:
         image: docker.io/greptime/greptimedb:<previous-version>
   ```

   If you use Frontend groups, set the image in every group instead of `frontend`. A group without its own image uses `image.tag`:

   ```yaml
   frontendGroups:
     - name: read
       template:
         main:
           image: docker.io/greptime/greptimedb:<previous-version>
   ```

2. When the Frontends and Flownodes are ready, set the earlier image for `datanode.podTemplate.main.image` in the same way, and apply the values.

3. When the Datanodes are ready, restore the earlier `image.tag` and every component `image` recorded in `values-before-upgrade.yaml`. Remove the overrides if you added them only for the rollback, and apply the values again. The Operator then changes Metasrv.

Without the Operator, enable maintenance mode, replace the nodes in the reverse order, and then disable maintenance mode.

If the cluster does not start on the earlier version, restore the metadata snapshot with [Recover a Cluster from a Metadata Snapshot](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md), or restore the data backup to a new cluster.
