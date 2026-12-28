---
keywords: [metadata recovery, metadata snapshot, disaster recovery, next table ID, recovery mode, table reconciliation, rollback]
description: Ordered procedure to recover a GreptimeDB cluster from a metadata snapshot, from stopping writes and restoring the snapshot to reconciling tables, verification, and rollback.
---

# Recover a Cluster from a Metadata Snapshot

Use this procedure when the metadata storage of a cluster is lost or damaged. It rebuilds the cluster from a [metadata snapshot](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) and reuses the existing data files in object storage and the WAL in Kafka, so you do not need to import the data again.

The procedure applies to clusters that store data in shared object storage and use Remote WAL. If the cluster uses the object store WAL, read [Restore a metadata snapshot](/enterprise/deployments-administration/object-store-wal.md#restore-a-metadata-snapshot) first. Regions can fail to open and unflushed writes can be lost.

## What is recovered

The snapshot contains the state at the time it was taken. DDL statements that ran later have the following results:

| Change after the snapshot | Result after recovery |
| --- | --- |
| Rows written to existing tables | Kept, including unflushed rows that are replayed from Kafka |
| Columns added | Restored by table reconciliation, including their data |
| Table renamed | The table has its old name. Rename it again |
| Table dropped | The table is listed again. Drop it again |
| Table created | The table is not in the recovered cluster. Create it again and load the data from a [data backup](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md) |

Take a snapshot after each batch of DDL changes, including repartitioning, to keep this list short.

## Before you begin

Prepare the following items:

- The latest metadata snapshot file, for example `metadata_snapshot.metadata.fb`.
- A **new, empty** metadata storage: a new etcd cluster, or a new MySQL or PostgreSQL database. Keep the old one unchanged for rollback.
- The `greptime` CLI of the same version as the cluster, with network access to the new storage.
- Access to the HTTP port (default `4000`) of Metasrv.

The commands use a cluster named `mycluster` in the `greptimedb` namespace, deployed with the `greptimedb-cluster` Helm chart. Without Kubernetes, stop and start the processes in the same order.

## Step 1: Stop writes and DDL

1. Stop the applications and collectors that write to the cluster or run DDL statements.
2. If the original Metasrv still responds, [pause the Procedure Manager](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md), wait for running procedures to finish, and record the next table ID. The pause request must reach the Metasrv leader. Other replicas return HTTP `503` with `The requested meta node is not leader`. Find the leader, forward its port, and pause:

   ```sql
   SELECT peer_hostname, peer_addr
   FROM information_schema.cluster_info
   WHERE peer_type = 'METASRV' AND node_status LIKE '%"is_leader":true%';
   ```

   ```bash
   kubectl -n greptimedb port-forward pod/<leader-pod> 4000:4000
   curl -X POST 'http://localhost:4000/admin/procedure-manager/pause'
   ```

   Table creations that were already accepted continue to assign table IDs. Wait until this query returns no rows:

   ```sql
   SELECT procedure_id, procedure_type, status
   FROM information_schema.procedure_info
   WHERE status IN ('Running', 'Retrying', 'PrepareRollback', 'RollingBack');
   ```

   Then read the next table ID:

   ```bash
   curl 'http://localhost:4000/admin/sequence/table/next-id'
   ```

3. If the original Metasrv does not respond, or the query above cannot run, list the table directories of each database in object storage. Each table with its own data files has a directory named after its table ID:

   ```bash
   aws s3 ls s3://<bucket>/<root>/data/greptime/public/
   ```

   Then follow [Resource ID Management](/user-guide/deployments-administration/maintenance/sequence-management.md) to calculate a next table ID above every ID that the original cluster can have assigned. Add the margin described there: logical tables of the Metric Engine use table IDs but have no directory.

## Step 2: Stop the cluster

Stop all components, so that no process uses the old metadata. Set the replicas to `0` in `values.yaml`, and apply the file:

```yaml
frontend:
  replicas: 0
datanode:
  replicas: 0
meta:
  replicas: 0
# If Flownode is enabled
flownode:
  replicas: 0
```

```bash
helm upgrade mycluster greptime/greptimedb-cluster \
  --version <chart-version> --namespace greptimedb --values values.yaml
kubectl -n greptimedb get pods
```

Continue when no Pod of the cluster is left. The PersistentVolumeClaims of the Datanodes are retained.

## Step 3: Restore the snapshot to an empty backend

1. Check that the snapshot contains the expected tables:

   ```bash
   greptime cli meta snapshot info \
       --file-path metadata_snapshot.metadata.fb \
       --inspect-key '__table_name*'
   ```

2. Restore it to the new storage. This example uses MySQL. For other backends and for snapshots in S3, see [Import operations](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#import-operations).

   ```bash
   greptime cli meta snapshot restore \
       --store-addrs 'mysql://user:password@127.0.0.1:3306/greptimedb_meta_new' \
       --backend mysql-store \
       --file-path metadata_snapshot.metadata.fb
   ```

Check the output of the command. If the target is not empty, the command logs a warning, restores nothing, and still returns exit code `0`. Do not add `--force`: it mixes the snapshot with the existing keys. Use an empty target.

## Step 4: Start Metasrv on the new backend

Point `meta.backendStorage` at the new storage and start **one** Metasrv replica. With one replica, every request to the Metasrv Service reaches the leader. Leave the other components at `0`:

```yaml
meta:
  replicas: 1
  backendStorage:
    mysql:
      host: mysql.example.internal
      port: 3306
      database: greptimedb_meta_new
      table: greptime_metakv
      credentials:
        existingSecretName: greptimedb-meta-db
```

Without Helm, change `backend` and `store_addrs` in the [Metasrv configuration](/user-guide/deployments-administration/manage-metadata/configuration.md).

After Metasrv is ready, forward its HTTP port:

```bash
kubectl -n greptimedb port-forward svc/mycluster-meta 4000:4000
```

## Step 5: Set the next table ID

New tables must not reuse the ID of a table that the original cluster created after the snapshot. Reuse causes `Region ... is corrupted` errors.

1. Block failover, new DDL, and strict Region checks while the metadata is inconsistent:

   ```bash
   curl -X POST 'http://localhost:4000/admin/maintenance/enable'
   curl -X POST 'http://localhost:4000/admin/procedure-manager/pause'
   curl -X POST 'http://localhost:4000/admin/recovery/enable'
   ```

2. Compare the current value with the value from step 1:

   ```bash
   curl 'http://localhost:4000/admin/sequence/table/next-id'
   ```

3. If the value from step 1 is greater, set it. Otherwise, skip this command, which accepts only a value greater than the current one:

   ```bash
   curl -X POST 'http://localhost:4000/admin/sequence/table/set-next-id' \
     -H 'Content-Type: application/json' \
     -d '{"next_table_id": 2048}'
   ```

4. Restart Metasrv, forward the port again, and check that the next table ID is the new value and that the three modes are unchanged:

   ```bash
   kubectl -n greptimedb rollout restart deployment/mycluster-meta
   kubectl -n greptimedb rollout status deployment/mycluster-meta

   curl 'http://localhost:4000/admin/sequence/table/next-id'
   curl 'http://localhost:4000/admin/maintenance/status'
   curl 'http://localhost:4000/admin/recovery/status'
   curl 'http://localhost:4000/admin/procedure-manager/status'
   ```

## Step 6: Start Datanodes and Frontends

Restore the replicas of the Datanodes, wait until they are ready, and then restore the Frontends. Keep applications disconnected.

Recovery mode lets a Datanode start when the snapshot lists a Region whose data has been deleted. Without it, the Datanode exits with an `Empty region directory` error.

Check that all nodes are registered:

```sql
SELECT peer_id, peer_type, peer_addr, node_status
FROM information_schema.cluster_info;
```

## Step 7: Reconcile the tables

1. Resume the Procedure Manager and wait 10 seconds, until the change takes effect on Metasrv:

   ```bash
   curl -X POST 'http://localhost:4000/admin/procedure-manager/resume'
   ```

2. Start the reconciliation of all tables. The statement returns a procedure ID:

   ```sql no-run
   ADMIN reconcile_catalog();
   ```

3. Wait until the procedure is `Done`:

   ```sql no-run
   ADMIN procedure_state('<procedure-id>');
   ```

4. List the tables that were not reconciled. The catalog procedure can be `Done` while the procedure of a single table is `Failed`:

   ```sql
   SELECT procedure_id, procedure_type, status
   FROM information_schema.procedure_info
   WHERE status = 'Failed';
   ```

   To see the table and the reason, query the recorded events. Tables that were dropped after the snapshot fail with `Some regions are not opened`. Drop them in step 8.

   ```sql
   SELECT table_name, table_id, procedure_error
   FROM greptime_private.events
   WHERE type = 'reconcile_table' AND procedure_state = 'Failed';
   ```

For what reconciliation repairs, see [Table Reconciliation](/user-guide/deployments-administration/maintenance/table-reconciliation.md).

## Step 8: Verify and clean up

1. Compare the list of tables with your DDL records:

   ```sql
   SELECT table_schema, table_name, table_id
   FROM information_schema.tables
   WHERE table_schema NOT IN ('information_schema', 'pg_catalog')
   ORDER BY table_schema, table_name;
   ```

2. Query the latest rows of the important tables and compare the row counts of a known time range with your records.
3. Drop the tables that the original cluster had already dropped.
4. Rename and create the tables that changed after the snapshot. To load a single table from an Export/Import V2 backup, create it with the statement in `schema/ddl/<database>.sql`, and import its files. Run the statement for each chunk directory under `data/<database>/`:

   ```sql no-run
   COPY <table> FROM 's3://<backup-bucket>/<backup-path>/data/<database>/<chunk>/<table>.parquet'
   WITH (FORMAT = 'parquet')
   CONNECTION (REGION = '<region>', ACCESS_KEY_ID = '<key>', SECRET_ACCESS_KEY = '<secret>');
   ```

   `import-v2` imports whole databases. Use `COPY` here, so that append-only tables that already have their data do not get duplicate rows.

## Step 9: Resume the service

1. Disable recovery mode and maintenance mode:

   ```bash
   curl -X POST 'http://localhost:4000/admin/recovery/disable'
   curl -X POST 'http://localhost:4000/admin/maintenance/disable'
   ```

2. Restore the original number of Metasrv replicas, and start Flownode if you use it.
3. Reconnect the applications and collectors.
4. Take a new metadata snapshot, and point the scheduled backup at the new metadata storage.

## Roll back

- **Before step 6**: Only the new metadata storage was changed. Stop Metasrv and point `meta.backendStorage` at the old storage, or repeat the procedure from step 3 with another empty backend. If you paused the Procedure Manager in step 1, the pause is stored in the old storage. After the cluster runs on it again, send `POST /admin/procedure-manager/resume` to the Metasrv leader, so that DDL statements work.
- **From step 6 on**: Datanodes have opened the Regions with the recovered metadata, and tables created in step 8 use new table IDs. If a step fails:
  1. Pause the Procedure Manager and read the next table ID of this recovered cluster as in step 1. If you cannot read it, list the table directories and calculate the value again.
  2. Stop all components and create another empty backend.
  3. Repeat from step 3 with the same or an earlier snapshot. In step 5, use the largest next table ID from all attempts.
- **After step 9**: Do not point the cluster at the old metadata storage again. It does not contain the tables and Region changes made since the recovery.

Delete the old metadata storage only after the service has run on the new one and its backups succeed.
