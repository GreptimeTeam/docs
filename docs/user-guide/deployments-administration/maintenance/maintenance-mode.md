---
keywords: [GreptimeDB, maintenance mode, metasrv, cluster management, region scheduling, auto balancing, failover, upgrade, maintenance]
description: Guide for managing GreptimeDB cluster maintenance mode to safely perform operations like upgrades and maintenance while preventing automatic region scheduling and failover.
---

# Cluster Maintenance Mode

Maintenance mode is a safety feature in GreptimeDB that temporarily disables automatic cluster management operations.

This mode is particularly useful during:
- Cluster deployment
- Cluster upgrades
- Planned downtime
- Any operation that might temporarily affect cluster stability


## When to Use Maintenance Mode

### With GreptimeDB Operator
When Region Failover is enabled, GreptimeDB Operator turns on maintenance mode while it restarts Datanodes during an upgrade, and turns it off afterwards. If [GC](/user-guide/deployments-administration/manage-data/gc.md) is enabled without Region Failover, turn on maintenance mode manually before the upgrade and turn it off afterwards. See [Upgrade Procedure](/user-guide/deployments-administration/upgrade-procedure.md#upgrade-a-cluster-with-greptimedb-operator).

By default, Metasrv serves the maintenance API only on its HTTP port (default `4000`). GreptimeDB Operator `v0.6.0` and later use this port without additional configuration.

GreptimeDB Operator versions earlier than `v0.6.0` send maintenance requests to the RPC port (default `3002`). For these versions, set the following environment variable for each Metasrv instance in your existing `GreptimeDBCluster` resource:

The Operator does not merge the two environment variable lists. Keep existing entries in `spec.meta.template.main.env` and copy any variables Metasrv needs from `spec.base.main.env` into that list.

```yaml
spec:
  meta:
    template:
      main:
        env:
          - name: GREPTIME_METASRV_LEGACY_RPC_MAINTENANCE
            value: "true"
```

After the Metasrv Pods restart, the HTTP port continues to serve the maintenance API. The RPC port continues to serve gRPC and also exposes `/admin/maintenance` and its subpaths. It accepts the legacy query parameter form, so `GET /admin/maintenance?enable=true` **enables** maintenance mode. All other `/admin/*` endpoints remain HTTP-only.

Both ports enforce the same `user_provider` authentication and permission checks. Only the Metasrv leader can enable or disable maintenance mode.

To verify the configuration without changing maintenance mode, query its status on both ports. Run these commands where the Metasrv ports are reachable. The examples use the default ports on localhost:

```bash
curl --fail http://localhost:4000/admin/maintenance/status
curl --fail http://localhost:3002/admin/maintenance/status
```

Both requests should succeed and report the same maintenance state. Enabling the compatibility setting alone does not enable maintenance mode.

### Without GreptimeDB Operator
When upgrading a cluster without using GreptimeDB Operator, **you must manually enable Metasrv's maintenance mode before**:
1. Deploying a new cluster (maintenance mode should be enabled after metasrv nodes are ready)
2. Rolling upgrades of Datanode nodes
3. Metasrv nodes upgrades
4. Frontend nodes upgrades
5. Any operation that might cause temporary node unavailability

After the cluster is deployed/upgraded, you can disable the maintenance mode.

## Impact of Maintenance Mode

When maintenance mode is enabled:
- Auto Balancing (if enabled) will be paused
- Region Failover (if enabled) will be paused
- [GC](/user-guide/deployments-administration/manage-data/gc.md) (if enabled) will be paused, and manual GC requests are rejected
- Manual region operations are still possible
- Read and write operations continue to work normally
- Monitoring and metrics collection continue to function

## Managing Maintenance Mode
The maintenance mode can be enabled and disabled through Metasrv's HTTP interface at: `http://{METASRV}:{HTTP_PORT}/admin/maintenance/enable` and `http://{METASRV}:{HTTP_PORT}/admin/maintenance/disable`. Note that this interface listens on Metasrv's `HTTP_PORT`, which defaults to `4000`.

### Enable Maintenance Mode

:::danger
After calling the maintenance mode interface,
ensure you check that the HTTP status code returned is 200 and confirm that the response content meets expectations.
If there are any exceptions or the interface behavior does not meet expectations,
proceed with caution and avoid continuing with high-risk operations such as cluster upgrades.
:::

Enable maintenance mode by sending a POST request to the `/admin/maintenance/enable` endpoint. 

```bash
curl -X POST 'http://localhost:4000/admin/maintenance/enable'
```

The expected output is:
```bash
{"enabled":true}
```

If you encounter any issues or unexpected behavior, do not proceed with maintenance operations.

### Disable Maintenance Mode

:::danger
Before disabling maintenance mode,
you must confirm that **all components have returned to normal status**.
:::

Disable maintenance mode by sending a POST request to the `/admin/maintenance/disable` endpoint. 

Before disabling maintenance mode:
1. Ensure all components are healthy and operational
2. Verify that all nodes are properly joined to the cluster

```bash
curl -X POST 'http://localhost:4000/admin/maintenance/disable'
```

The expected output is:
```bash
{"enabled":false}
```

### Check Maintenance Mode Status

Check maintenance mode status by sending a GET request to the `/admin/maintenance/status` endpoint.

```bash
curl -X GET http://localhost:4000/admin/maintenance/status
```

The expected output is:
```bash
{"enabled":false}
```

## Troubleshooting

### Common Issues

1. **Maintenance mode cannot be enabled**
   - Verify Metasrv is running and accessible
   - Check if you have the correct permissions
   - Ensure the HTTP port is correct
   - If the response is HTTP `503` with `The requested meta node is not leader`, send the request to the Metasrv leader

### Best Practices

1. Always verify the maintenance mode status before and after operations
2. Have a rollback plan ready
3. Monitor cluster health during maintenance
4. Document all changes made during maintenance
