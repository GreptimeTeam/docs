---
keywords: [GreptimeDB, metadata backup, restore, migration, etcd, MySQL, PostgreSQL, disaster recovery]
description: Guide for backing up, restoring, and migrating GreptimeDB metadata across different storage backends (etcd, MySQL, PostgreSQL) with best practices for data consistency.
---

# Backup and Restore, Migrate

GreptimeDB provides metadata backup and restore capabilities through its CLI tool. This functionality supports all major metadata storage backends including etcd, MySQL, and PostgreSQL. For detailed instructions on using these features, refer to the [Backup and Restore](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) guide.

## Backup

For optimal backup reliability, schedule metadata backups during periods of low DDL (Data Definition Language) activity. This helps ensure data consistency and reduces the risk of partial or incomplete backups.

To perform a backup:

1. Verify that your GreptimeDB cluster is operational
2. Execute the backup using the CLI tool, follows the export metadata steps in [Backup and Restore](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) guide.
3. Ensure the backup output file is created, and the file size is greater than 0.

## Restore

If the cluster uses the object store WAL, read [Restore a metadata snapshot](/enterprise/deployments-administration/object-store-wal.md#restore-a-metadata-snapshot) first. Regions can fail to open and unflushed writes can be lost.

To restore from a backup:

1. Use the CLI tool to restore the metadata, follows the import metadata steps in [Backup and Restore](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) guide.
2. Restart the GreptimeDB cluster to apply the restored metadata. If tables may have been dropped after the backup, start Metasrv first and enable [Recovery Mode](/user-guide/deployments-administration/maintenance/recovery-mode.md) before you start the Datanodes. Otherwise, a Datanode can fail to start with an [`Empty region directory` error](/user-guide/deployments-administration/maintenance/table-reconciliation.md#empty-region-directory-error).
3. Follow [Determine whether to set the next table ID](/user-guide/deployments-administration/maintenance/sequence-management.md#determine-whether-to-set-the-next-table-id) and make sure the next table ID is greater than every table ID the original cluster assigned. Do not create tables or resume writes before this step is complete.
4. Call the [Table Reconciliation](/user-guide/deployments-administration/maintenance/table-reconciliation.md) function to repair the table metadata inconsistency. If you enabled Recovery Mode in step 2, keep it enabled until this step is complete. [Setting the next table ID](/user-guide/deployments-administration/maintenance/sequence-management.md#set-next-table-id) ends with disabling Recovery Mode and resuming the Procedure Manager. Reconciliation needs the Procedure Manager, so start it only after the resume request succeeds on the leader Metasrv, but [disable Recovery Mode](/user-guide/deployments-administration/maintenance/recovery-mode.md#disable-recovery-mode) only after the tables are reconciled.

## Migrate

We recommend to migrate metadata during periods of low DDL (Data Definition Language) activity to ensure data consistency and minimize the risk of partial or incomplete migrations.

If the cluster uses the object store WAL, read [Restore a metadata snapshot](/enterprise/deployments-administration/object-store-wal.md#restore-a-metadata-snapshot) first. Regions can fail to open and unflushed writes can be lost.

Migrate metadata from one metadata storage to another.

1. [Pause metadata changes](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md) and wait for running procedures to finish. To check them, run the `INFORMATION_SCHEMA.PROCEDURE_INFO` query in [Set next table ID](/user-guide/deployments-administration/maintenance/sequence-management.md#set-next-table-id).
2. Backup the metadata from the source storage.
3. Restore the metadata to the target storage.
4. Point Metasrv at the target storage. Change `backend` and `store_addrs` in the [Metasrv configuration](/user-guide/deployments-administration/manage-metadata/configuration.md), or `meta.backendStorage` in the [Helm chart values](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#configuring-metasrv-backend-storage). `meta.backendStorage` accepts only one backend, so remove the previous entry, such as `meta.backendStorage.etcd`.
5. Restart the whole GreptimeDB cluster(all components) to apply the restored metadata.
6. Resume metadata changes.

