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

The following steps give the order of the operations. For the complete procedure with commands, verification, and rollback, see [Recover a Cluster from a Metadata Snapshot](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md).

To restore from a backup:

1. Use the CLI tool to restore the metadata, follows the import metadata steps in [Backup and Restore](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) guide.
2. Restart the GreptimeDB cluster to apply the restored metadata.
3. Set the [Next Table ID](/user-guide/deployments-administration/maintenance/sequence-management.md) to the original cluster's next table ID.
4. Call the [Table Reconciliation](/user-guide/deployments-administration/maintenance/table-reconciliation.md) function to repair the table metadata inconsistency.

## Migrate

We recommend to migrate metadata during periods of low DDL (Data Definition Language) activity to ensure data consistency and minimize the risk of partial or incomplete migrations.

If the cluster uses the object store WAL, read [Restore a metadata snapshot](/enterprise/deployments-administration/object-store-wal.md#restore-a-metadata-snapshot) first. Regions can fail to open and unflushed writes can be lost.

Migrate metadata from one metadata storage to another.

1. Backup the metadata from the source storage.
2. Restore the metadata to the target storage.
3. Restart the whole GreptimeDB cluster(all components) to apply the restored metadata.

