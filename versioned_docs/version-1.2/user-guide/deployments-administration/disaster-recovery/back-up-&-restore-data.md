---
keywords: [backup and restore, GreptimeDB, export tool, import tool, database backup, database restoration, command syntax, best practices]
description: Describes how to use GreptimeDB's Export and Import tools for database backup and restoration, including command syntax, options, usage scenarios, best practices, troubleshooting, and performance tips.
---

# Data Export & Import

This guide describes how to use GreptimeDB's Export and Import tools for database data backup and restoration operations. 

For new backups, use [Export/Import V2](./export-import-v2.md). It creates snapshots that you can verify, and it resumes interrupted exports and imports. Use the commands on this page to maintain existing export scripts or to restore the backups they created.

For detailed command-line options and advanced configurations, please refer to [Data Export & Import](/reference/command-lines/utilities/data.md).

## Before you begin

The CLI writes the SQL files, and the GreptimeDB server reads and writes the data files. Choose the backup location based on your deployment:

- **Standalone with local files**: Run the CLI on the server host. Set `--output-dir` and `--input-dir` to an absolute path under `storage.copy_root`, which defaults to `<data_home>/copy`. The server rejects data files outside this directory. For details, see [Migrate Local SQL File Access](/user-guide/deployments-administration/migrate-local-sql-file-access.md).
- **Cluster**: Export to object storage, which every node can reach.

With `--target schema`, only the CLI reads and writes files, so any local directory works.

## Export Operations

### Full Databases Backup
Export every database into its own directory, including all tables and their data.
```bash
# Export all databases backup
greptime cli data export \
    --addr localhost:4000 \
    --output-dir <data_home>/copy/greptimedb
```
The output directory structure is as follows:
```
<output-dir>/
└── greptime/
    └── <database>/
        ├── create_database.sql
        ├── create_tables.sql
        ├── copy_from.sql
        └── <data files>
```

#### Export to S3

Export all databases backup to S3:
```bash
greptime cli data export \
    --addr localhost:4000 \
    --s3 \
    --s3-bucket <YOUR_S3_BUCKET> \
    --s3-access-key-id <YOUR_S3_ACCESS_KEY_ID> \
    --s3-secret-access-key <YOUR_S3_SECRET_ACCESS_KEY> \
    --s3-region <YOUR_S3_REGION> \
    --s3-root <YOUR_S3_ROOT> \
    --s3-endpoint <YOUR_S3_ENDPOINT>
```

To restore this backup, see [Restore from an S3 export](#restore-from-an-s3-export).

:::warning
Each exported `copy_from.sql` contains the S3 access key ID and secret access key in plain text. Use dedicated credentials that can access only the backup location, and restrict read access to the backup.

To keep the SQL files out of the bucket, add `--ddl-local-dir <LOCAL_DIR>` to the export command. The CLI then writes all SQL files, including `copy_from.sql`, to that directory.
:::

### Export with Basic Authentication
If the GreptimeDB instance has authentication enabled, pass the credentials with `--auth-basic`:
```bash
greptime cli data export \
    --addr localhost:4000 \
    --output-dir <data_home>/copy/greptimedb \
    --auth-basic <username>:<password>
```

### Schema-Only Operations
Export only schemas without data. This operation exports `CREATE TABLE` statements into SQL files, allowing you to backup table structures without the actual data.
```bash
# Export only schemas
greptime cli data export \
    --addr localhost:4000 \
    --output-dir /tmp/backup/schemas \
    --target schema
```

### Time-Range Based Backup
Use a time range to archive or migrate the data of a specific period. The start time is inclusive, and the end time is exclusive.

Rows are selected by their time index. For disaster recovery, take full backups: a full backup also captures late-arriving rows, updates, and deletions outside the range.
```bash
# Export data within specific time range
greptime cli data export --addr localhost:4000 \
    --output-dir <data_home>/copy/timerange \
    --start-time "2024-01-01 00:00:00" \
    --end-time "2024-02-01 00:00:00"
```

### Specific Database Backup
```bash
# To export a specific database
greptime cli data export \
    --addr localhost:4000 \
    --output-dir <data_home>/copy/greptimedb \
    --database '{my_database_name}'
```

## Import Operations

<AnchorAlias id="full-databases-backup-1" />

### Full Databases Import
Import every database from a backup directory produced by `greptime cli data export`.
```bash
# Import all databases
greptime cli data import \
    --addr localhost:4000 \
    --input-dir <data_home>/copy/greptimedb
```

### Import with Basic Authentication
If the GreptimeDB instance has authentication enabled, pass the credentials with `--auth-basic`:
```bash
greptime cli data import \
    --addr localhost:4000 \
    --input-dir <data_home>/copy/greptimedb \
    --auth-basic <username>:<password>
```

<AnchorAlias id="schema-only-operations-1" />

### Schema-Only Import
Import only schemas without data. This operation imports `CREATE TABLE` statements from SQL files, allowing you to restore table structures without the actual data.
```bash
# Import only schemas
greptime cli data import \
    --addr localhost:4000 \
    --input-dir /tmp/backup/schemas \
    --target schema
```

<AnchorAlias id="specific-database-backup-1" />

### Specific Database Import
```bash
# Import a specific database
greptime cli data import \
    --addr localhost:4000 \
    --input-dir <data_home>/copy/greptimedb \
    --database '{my_database_name}'
```

### Restore from an S3 export

`greptime cli data import` reads SQL files from a local directory. To restore an S3 export, import the schemas with the CLI, and then let the server load the data files from S3:

1. Download the SQL files. If you exported with `--ddl-local-dir`, skip this step and use that directory in the following steps.

   ```bash
   aws s3 cp --recursive s3://<YOUR_S3_BUCKET>/<YOUR_S3_ROOT>/ ./backup-sql/ \
       --exclude "*" --include "*.sql"
   ```

2. Import the schemas:

   ```bash
   greptime cli data import \
       --addr localhost:4000 \
       --input-dir ./backup-sql \
       --target schema
   ```

3. For each database, load the data files. The first line of `copy_from.sql` is a commented-out `COPY DATABASE ... FROM 's3://...'` statement that contains the S3 path and credentials. Remove the leading `-- ` and run the statement with a SQL client, for example:

   ```bash
   sed -n '1s/^-- //p' ./backup-sql/greptime/<database>/copy_from.sql \
       | mysql -h 127.0.0.1 -P 4002
   ```

   If you moved the backup or rotated the credentials, update the path and the `CONNECTION` options before you run the statement.

4. Query the restored tables to check the data, and delete the downloaded SQL files, which contain the credentials.

## Best Practices

1. **Parallelism Configuration**
   - Adjust `--export-jobs`/`--import-jobs` based on available system resources
   - Start with a lower value and increase gradually
   - Monitor system performance during operations

2. **Backup Strategy**
   - Take full backups on a regular schedule for disaster recovery
   - Use time ranges to archive or migrate the data of a specific period

3. **Error Handling**
   - Check the `Success N/M jobs` lines in the command output. The exit code is `0` even when some jobs fail, so a backup or restore is complete only when `N` equals `M`
   - Keep logs for troubleshooting

## Performance Tips

1. **Export Performance**
   - Use time ranges for large datasets
   - Adjust parallel jobs based on CPU/Memory
   - Consider network bandwidth limitations

2. **Import Performance**
   - Monitor database resources

## Troubleshooting

1. **Connection Errors**
   - Verify server address and port
   - Check network connectivity
   - Ensure authentication credentials are correct

2. **Permission Issues**
   - Verify read/write permissions on output/input directories
   - For local files, verify that the directory is under `storage.copy_root`

3. **Resource Constraints**
   - Reduce parallel jobs
   - Ensure sufficient disk space
   - Monitor system resources during operations
