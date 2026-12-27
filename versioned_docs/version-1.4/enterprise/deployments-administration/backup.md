---
keywords: [backup metadata, backup database, GreptimeDB backup]
description: GreptimeDB backup guide, including steps for backing up metadata and databases.
---

# Backup

## Backup Metadata

The metadata store of a GreptimeDB cluster can be stored in etcd or a relational database.
For production clusters,
it is recommended to use cloud provider managed relational database services (RDS) with periodic backup features enabled.

Please refer to [Metadata Export & Import documentation](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md) for the details.

## Backup Database

Object storage typically maintains multiple replicas,
so GreptimeDB data stored on object storage is protected against disk and node failures.
To also recover from accidental drops, deletes, or incorrect writes, back up the database regularly.

Use one of the following methods to create backups:

- [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md): creates snapshots that can be verified, and resumes interrupted exports and imports.
- [Data Export & Import](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-data.md): exports data with `COPY DATABASE`.

In a GreptimeDB Enterprise cluster, you can also enable [soft-drop](/enterprise/soft-drop.md) to restore a dropped table within its retention period.

You can also enable versioning on the object storage bucket to recover objects that were deleted or overwritten by mistake. Do not enable versioning on a bucket that a cluster with the [object store WAL](/enterprise/deployments-administration/object-store-wal.md#object-store) uses.

