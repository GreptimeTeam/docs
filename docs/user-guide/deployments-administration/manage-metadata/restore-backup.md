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

Follow [Recover a Cluster from a Metadata Snapshot](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md). It contains the commands, verification, and rollback for each step. The order is:

1. Stop writes and DDL, and determine the [next table ID](/user-guide/deployments-administration/maintenance/sequence-management.md) of the original cluster.
2. Stop all components.
3. [Restore the snapshot](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#import-operations) into a new, empty metadata store.
4. Start only Metasrv on the new store. Turn on maintenance mode and recovery mode, pause the Procedure Manager, and set the next table ID.
5. Start Datanode and Frontend, resume the Procedure Manager, and [reconcile the table metadata](/user-guide/deployments-administration/maintenance/table-reconciliation.md).
6. Verify the tables, and then turn off recovery mode and maintenance mode.

## Migrate

We recommend to migrate metadata during periods of low DDL (Data Definition Language) activity to ensure data consistency and minimize the risk of partial or incomplete migrations.

If the cluster uses the object store WAL, read [Restore a metadata snapshot](/enterprise/deployments-administration/object-store-wal.md#restore-a-metadata-snapshot) first. Regions can fail to open and unflushed writes can be lost.

Migrate metadata from one metadata storage to another.

1. [Pause the Procedure Manager](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md) and wait for running procedures to finish, so that the snapshot contains all metadata changes. To check them, run the `INFORMATION_SCHEMA.PROCEDURE_INFO` query in [Set next table ID](/user-guide/deployments-administration/maintenance/sequence-management.md#set-next-table-id).
2. Back up the metadata from the source storage.
3. Stop all components of the cluster.
4. Restore the metadata to the target storage, which must be empty.
5. Point Metasrv to the target storage: change `backend` and `store_addrs` in the [Metasrv configuration](/user-guide/deployments-administration/manage-metadata/configuration.md), or `meta.backendStorage` in the [Helm chart values](/user-guide/deployments-administration/deploy-on-kubernetes/common-helm-chart-configurations.md#configuring-metasrv-backend-storage). `meta.backendStorage` accepts only one backend, so remove the previous entry. Then start all components.
6. Check that the Procedure Manager is running, and resume it if it is paused.

