---
keywords: [drain datanode, decommission datanode, node scheduling, Leader Region migration, GreptimeDB cluster maintenance]
description: Guide to draining Leader Regions off a Datanode with the Metasrv admin HTTP API, tracking the procedure, and restoring scheduling.
---

# Drain a Datanode

Draining moves the Leader Regions of a Datanode to other Datanodes so that the node can be taken out of service without losing write availability. Metasrv keeps the node out of Region placement until you restore scheduling explicitly.

:::warning
Draining requires a distributed cluster whose Datanodes use shared storage, the same prerequisite as [Region Migration](/user-guide/deployments-administration/manage-data/region-migration.md). Draining is not available on standalone instances.
:::

## What draining does

- Metasrv marks the Datanode unschedulable when the procedure starts, and it does not place new Regions on the node during or after the drain.
- Leader Regions on the node are migrated to other Datanodes. When you do not specify a destination, Metasrv chooses one for each Region.
- Follower Regions are not migrated. The node still stores and serves the Follower Regions it holds. Draining neither stops the Datanode process nor removes the node from the cluster.
- The operation is an asynchronous procedure: the HTTP request returns a procedure ID, migrations continue in the background, and a Metasrv restart resumes them.
- The node stays unschedulable after the procedure finishes, whether it succeeded or failed. Restoring scheduling is a separate step.

## Prerequisites

- A distributed cluster using shared storage.
- Access to the **leader** Metasrv's HTTP listener (default port `4000`). `GET /admin/leader` identifies the leader by its advertised gRPC address; use that node's HTTP address for the requests below. A follower returns HTTP `503` with error code `1012`.
- Restrict network access to the HTTP listener. If a user provider is configured, authenticate with an account authorized to administer Metasrv. See [Admin API](/contributor-guide/metasrv/admin-api.md).

## Check the scheduling state

```bash
curl -X GET 'http://localhost:4000/admin/datanode/scheduling/status?node_id=1'
```

```json
{"node_id":1,"schedulable":true}
```

`schedulable` is `true` for a node that was never drained.

## Start the drain

```bash
curl -X POST 'http://localhost:4000/admin/datanode/drain' \
  -H 'Content-Type: application/json' \
  -d '{"node_id": 1, "target_node_id": 2, "parallelism": 8, "strategy": "fail_fast", "timeout": "30m"}'
```

```json
{"procedure_id":"a3b9f746-81c2-4e65-9d07-6f2c8b104ea5"}
```

The request accepts these optional fields:

- `target_node_id`: the destination Datanode. When it is omitted, Metasrv chooses a destination for each Region. It must differ from `node_id`, otherwise the request returns HTTP `400`.
- `parallelism`: how many Leader Region migrations run concurrently, from 1 to 32. Defaults to `4`.
- `strategy`: `try_all` keeps migrating the remaining Regions after a failure and reports the Regions it could not migrate; `fail_fast` stops the drain after a batch with a failed migration. Defaults to `try_all`.
- `timeout`: the budget of the whole drain, measured from submission. It accepts human-readable durations such as `"30m"` or `"1h 30m"` and defaults to `20m`.

Omit a field to use its default. An explicit `null` is rejected for `parallelism`, `strategy`, and `timeout`.

When you omit `target_node_id`, Metasrv uses its configured selector to choose a destination for each Region. If the source Datanode has affinity requirements, Metasrv first tries to meet them. If no eligible Datanode matches, Metasrv retries without affinity so the drain can continue, even when other placement operations require a match. If Metasrv cannot determine the source Datanode's affinity, it selects a destination without applying affinity. In all cases, Metasrv excludes the source Datanode, unschedulable Datanodes, and Datanodes that already host the Region.

Further drain requests for the same node, including identical ones, are rejected while its drain runs. Track the running procedure instead of retrying the request.

## Wait for the procedure

```bash
curl -X GET 'http://localhost:4000/admin/procedure/status?procedure_id=a3b9f746-81c2-4e65-9d07-6f2c8b104ea5'
```

```json
{"procedure_id":"a3b9f746-81c2-4e65-9d07-6f2c8b104ea5","status":"Done","error":null}
```

`status` is `Running` while migrations are in progress. When the drain cannot migrate some Leader Regions or stops on a terminal error, it ends as `Failed`; `error` carries the failure and lists the Regions the drain could not migrate. Regions that already migrated stay migrated.

`Done` means the drain has no further migrations to dispatch. It does not prove that the node leads no Region. After a Metasrv restart, recovered Region migrations continue independently; the drain leaves Regions that already have a running migration alone, so it can report `Done` while those migrations are still `Running`. `Done` also reports no migrated count.

If the drain failed, remove the cause and submit the drain again. The new procedure rescans the node's remaining Leader Regions and skips the Regions that already moved, so a drain that fails on a few Regions does not start over.

If the Metasrv leader changes during the drain, query the procedure status on the new leader.

## Verify that no Leader Region remains

Scheduling status and procedure status do not report placement. Query the Regions the node still leads in the current catalog:

```sql
SELECT table_schema, table_name, region_id
FROM information_schema.region_peers
WHERE peer_id = 1 AND is_leader = 'Yes';
```

The result must be empty before you take the node offline. `region_peers` lists every peer in the current catalog, so rows with `is_leader = 'No'` are the Follower Regions that stay on the node and do not block shutdown. A Region still migrating off the node is still led by it, so wait for the query to return no rows instead of relying on `Done`.

`region_peers` covers one catalog at a time. Repeat the query for every catalog of the cluster and require an empty result for each one. Qualifying the table name, for example `greptime.information_schema.region_peers`, checks a specific catalog.

## Restore scheduling

After the maintenance window, or when the node should receive Regions again, restore placement explicitly:

```bash
curl -X POST 'http://localhost:4000/admin/datanode/mark-schedulable' \
  -H 'Content-Type: application/json' \
  -d '{"node_id": 1}'
```

```json
{"node_id":1,"schedulable":true}
```

The call is idempotent, so repeating it succeeds. It fails while a drain of the same node runs and until Metasrv finishes procedure recovery after a restart.

## Behavior and limits

- The drain budget defaults to 20 minutes, counted from the submission, and `timeout` changes it for one request. A drain that exceeds its budget ends as `Failed`.
- Up to four Leader Regions are migrated concurrently by default; `parallelism` sets a value from 1 to 32.
- `strategy` decides what happens after a failed migration. `try_all`, the default, keeps migrating the remaining Regions; `fail_fast` stops after the batch with the failure.
- The procedure does not remove the Datanode from the cluster and does not migrate Follower Regions. Taking the node offline with Follower Regions still on it interrupts reads served by those Regions.

## Responses and errors

Successful requests return HTTP `200`. Successful responses and errors from the admin API default to JSON. For example, submitting a drain while another drain of the same node is running returns HTTP `500`:

```json
{"code":1006,"error":"Another drain procedure is running for datanode: 1","execution_time_ms":0}
```

To read a response as plain text, add `-H 'Accept: text/plain'` to the same curl command. For errors from the admin API, the body contains only the error message; the HTTP status and the `x-greptime-err-code` header do not change. A timeout in the HTTP middleware can return HTTP `408` with no body or error-code header.

- `1012` (`NotLeader`, HTTP `503`): the request reached a follower. Send it to the leader's HTTP listener.
- `1006` (`IllegalState`, HTTP `500`): another drain of the node is running, a drain is in progress when you restore scheduling, or Metasrv has not completed procedure recovery.
- `1004` (`InvalidArguments`, HTTP `400`): the drain target equals the source node, `parallelism` is outside 1–32, `timeout` is zero or too large to schedule, or the `procedure_id` is malformed.
- `1013` (`ResourceNotFound`, HTTP `404`): the `procedure_id` is a valid UUID, but no procedure was found for it.
- HTTP `422` (code `1004`): the body is valid JSON but does not match the request, for example because `node_id` is missing, `strategy` is unknown, or `timeout` is not a duration. Malformed JSON returns HTTP `400`; a non-JSON content type returns HTTP `415`.
