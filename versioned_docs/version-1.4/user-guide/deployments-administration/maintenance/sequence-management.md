---
keywords: [GreptimeDB, resource ID maintenance, metasrv, metadata, maintenance, next table ID, table ID]
description: Guide for maintaining and updating resource IDs in GreptimeDB clusters, including resetting next table ID after metadata restoration.
---
# Resource ID Management

Resource ID management is primarily used to manually set resource identifiers (such as table IDs) when restoring a cluster from a [Metadata Backup](/user-guide/deployments-administration/manage-metadata/restore-backup.md). This is because the backup file may not contain the latest `next table ID` value, which could lead to resource conflicts or data inconsistencies if not properly reset.

This page describes one step of the recovery. For the complete procedure, see [Recover a Cluster from a Metadata Snapshot](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md).

### Understanding the Relationship Between Table ID and Next Table ID

In GreptimeDB:
- **Table ID**: Each table has a unique numeric identifier used internally by the database to identify and manage tables
- **Next Table ID**: The system-reserved next available table ID value. When creating a new table, the system automatically assigns this ID to the new table and then increments the `next table ID`. Metasrv reserves IDs in ranges of 10, so the value returned by the API can be up to 10 greater than the next ID to be assigned

**Example:**
- Suppose the current cluster has tables with IDs 1001, 1002, and 1003
- The next table ID to be assigned is 1004. The API can return a higher value, because Metasrv reserves IDs in ranges
- When creating a new table, the system assigns ID 1004 to the new table and updates the `next table ID` to 1005
- If during backup restoration, the `next table ID` is still 1002, it would conflict with existing table IDs 1002 and 1003 (you would encounter the error `Region 1024 is corrupted, reason: ` when starting the Datanode)


Under normal circumstances, resource IDs are automatically maintained by the database and require no manual intervention. However, in certain special scenarios (such as restoring a cluster from metadata backup where new tables were created after the backup), the `next table ID` in the backup may lag behind the actual cluster state, requiring manual adjustment.

### Determine whether to set the next table ID

Compare the `next table ID` of the restored cluster with the value that the original cluster had reached. `INFORMATION_SCHEMA.TABLES` on the restored cluster lists only the tables in the snapshot, so get the original value as described in step 2.

1. Get the `next table ID` of the restored cluster via API (see [Get next table ID](#get-next-table-id)).
2. Find the value that the original cluster had reached:
   - If the original Metasrv is still available, pause its Procedure Manager and wait for in-flight procedures to finish, as in steps 1 and 2 of [Set next table ID](#set-next-table-id). Then get its `next table ID` via the same API.
   - If the original cluster is not available, calculate a value above every ID it can have assigned:
     1. Take the larger of the value from step 1 and the largest table ID in the shared storage plus one. Each table with its own data files has a directory named after its table ID, in the form `data/<catalog>/<schema>/<table_id>/` under the storage root. Logical tables of the Metric Engine have no directory, so the directories alone do not show the largest ID in use.
     2. Add a margin for the IDs assigned after the backup. The margin must exceed the number of tables created since then, including logical tables and failed attempts, plus 10 for each Metasrv restart or leader change. Prometheus Remote Write and OTLP metrics create one logical table per metric name.

     Table IDs are 32-bit integers and do not need to be contiguous, so use a generous margin. For example, if the larger value is 1034 and fewer than 10,000 tables were created since the backup, set the `next table ID` to 101034. If you cannot estimate the number of tables, keep DDL and writes paused until you can establish it from ingestion or Metasrv logs.
3. If the value from step 2 is greater than the value from step 1, follow [Set next table ID](#set-next-table-id) to set the `next table ID` to the value from step 2. Otherwise, no change is needed.

`set-next-id` accepts only a value greater than the current `next table ID` of the restored cluster.



You can get or set the `next table ID` using Metasrv's HTTP interface at the following endpoints: `http://{METASRV}:{HTTP_PORT}/admin/sequence/table/next-id` (to get) and `http://{METASRV}:{HTTP_PORT}/admin/sequence/table/set-next-id` (to set). This interface listens on Metasrv's `HTTP_PORT`, which defaults to `4000`.

Send every `POST` request on this page to the leader Metasrv. `GET /admin/leader` identifies the leader by its advertised gRPC address; use the HTTP address of that node. Any other node returns HTTP `503` with error code `1012`. `GET` requests for the state succeed on every node, so they do not show whether a node is the leader.

### Set next table ID

To safely update the `next table ID`, follow this step-by-step process:

1. **Block new procedure submissions** - Pause the Procedure Manager. This rejects newly submitted procedures, including table creation. It does not suspend or cancel procedures that were already accepted, and their child procedures keep running. See [Prevent Metadata Changes](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md).
2. **Wait for in-flight procedures to finish** - Poll until no procedure is still in progress:

   ```sql
   SELECT procedure_id, procedure_type, status
   FROM INFORMATION_SCHEMA.PROCEDURE_INFO
   WHERE status IN ('Running', 'Retrying', 'PrepareRollback', 'RollingBack');
   ```

   Proceed only when this returns no rows. Terminal states such as `Done`, `Failed` and `Poisoned` are not included: their runners have already exited and released their locks, and the rows stay visible until background cleanup removes them. If procedures keep running past the window you allotted, stop here and investigate instead of changing the sequence. See [PROCEDURE_INFO](/reference/sql/information-schema/procedure-info.md).
3. **Enable cluster recovery mode** - Setting the `next table ID` is only allowed in recovery mode. See [Cluster Recovery Mode](/user-guide/deployments-administration/maintenance/recovery-mode.md) for more details.
4. **Set the next table ID** - Use the HTTP interface to set the `next table ID`.
5. **Restart metasrv nodes** - This ensures the new `next table ID` is properly applied. After the restart, wait until a leader is elected, and find it again with `GET /admin/leader`. On the leader, confirm that recovery mode is still enabled and that the Procedure Manager is still paused, then verify the new `next table ID`.
6. **Disable cluster recovery mode** - Then resume the Procedure Manager to return to normal cluster operations. If a request returns error code `1012`, find the leader and send the request again. If you are recovering a cluster from a metadata snapshot, skip this step: keep recovery mode on and the Procedure Manager paused, and continue with [starting Datanode and Frontend](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md#step-6-start-datanodes-and-frontends).

:::warning
Recovery mode does not block DDL on its own. It only gates the `set-next-id` endpoint and relaxes Datanode startup checks. Pausing the Procedure Manager is what stops new metadata changes.
:::

Set the `next table ID` by sending a POST request to the `/admin/sequence/table/set-next-id` endpoint:

```bash
curl -X POST 'http://localhost:4000/admin/sequence/table/set-next-id' \
  -H 'Content-Type: application/json' \
  -d '{"next_table_id": 2048}'
```

The expected output is (the `next_table_id` may be different):

```bash
{"next_table_id":2048}
```

### Get next table ID

```bash
curl -X GET 'http://localhost:4000/admin/sequence/table/next-id'
```

The expected output is (the `next_table_id` may be different):

```bash
{"next_table_id":1254}
```
