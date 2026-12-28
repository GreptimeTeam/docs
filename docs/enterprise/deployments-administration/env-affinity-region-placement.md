---
keywords: [enterprise, metasrv, datanode, region placement, env affinity selector, availability zone]
description: Configure GreptimeDB Enterprise to place the Regions of new tables on Datanodes in the same availability zone or region as the Frontend that receives the CREATE TABLE request.
---

# Configure Environment Affinity for Region Placement

Environment affinity places the Regions of a new table on Datanodes in the same environment, such as an availability zone or a cloud region, as the Frontend that receives the `CREATE TABLE` request. Use it when Frontends and Datanodes are deployed across zones or regions, to avoid the latency and transfer cost of cross-zone traffic.

:::tip NOTE
This feature is for the Enterprise Edition only. Please do not use the open-source image to enable this feature. Please [contact us](https://greptime.com/contactus) if you want to use it.
:::

<AnchorAlias id="how-it-works" />

## Configure heartbeat environment variables

Set the environment variables that describe the location on every Frontend and Datanode process:

```shell
REGION=us-east
AZ=az-a
```

List their names in the top-level `heartbeat_env_vars` option of every Frontend and Datanode:

```toml
heartbeat_env_vars = ["REGION", "AZ"]
```

:::warning
Do not include sensitive variables in `heartbeat_env_vars`. Their values are sent to Metasrv and stored there.
:::

For general heartbeat configuration, see [Heartbeat configuration](/user-guide/deployments-administration/configuration.md#heartbeat-configuration).

## Configure Metasrv

Add the following to the Metasrv configuration:

```toml
selector = "load_based"

[[plugins]]
[plugins.env_affinity_selector]
enable = true
affinity_keys = ["REGION", "AZ"]
fallback_selector = "error"
```

| Option | Default | Description |
| --- | --- | --- |
| `enable` | — | Set to `true` to enable environment affinity. |
| `affinity_keys` | `["AZ"]` | Names of the environment variables whose values must be the same on the Frontend and the Datanodes. |
| `fallback_selector` | `"error"` | What to do when the Regions cannot be placed in the same environment. See [Fallback behavior](#fallback-behavior). |

The top-level `selector` option determines how Metasrv chooses among the Datanodes in the matching environment. Its value is `round_robin`, `lease_based`, or `load_based`.

## Fallback behavior

| `fallback_selector` | Behavior |
| --- | --- |
| `error` | Table creation fails if the matching environment does not have enough Datanodes, or if the Frontend does not report every variable in `affinity_keys`. Regions are never placed outside the matching environment. |
| `base_selector` | The table is created, and its Regions can be placed on any Datanode. Metasrv logs a warning. |

The `strict` option is not supported. Use `fallback_selector` instead.

## Kubernetes example

The following Helm values show a cluster deployed across two availability zones, `az-a` and `az-b`. A node selector pins each [datanode group](/enterprise/deployments-administration/deploy-on-kubernetes/configure-datanode-groups.md) to its zone.

Replace `az-a` and `az-b` with the `topology.kubernetes.io/zone` label values of your nodes. The frontends read `AZ` from this label, so the datanode groups must use the same values.

Frontend Pods get the label from [Pod topology labels](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/#pod-topology-labels), which Kubernetes 1.35 and later enables by default. On Kubernetes 1.33 and 1.34, enable the `PodTopologyLabelsAdmission` feature gate. On earlier versions, or if you cannot enable the feature gate, [deploy one frontend group per zone](#deploy-one-frontend-group-per-zone). If the label is missing, table creation fails with `fallback_selector = "error"`.

```yaml
frontend:
  replicas: 2
  configData: |
    heartbeat_env_vars = ["REGION", "AZ"]
  podTemplate:
    main:
      env:
        - name: REGION
          value: us-east
        - name: AZ
          valueFrom:
            fieldRef:
              fieldPath: metadata.labels['topology.kubernetes.io/zone']

datanode:
  enabled: false

datanodeGroups:
  - name: az-a
    replicas: 3
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-a
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-a
  - name: az-b
    replicas: 3
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-b
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-b

meta:
  configData: |
    selector = "load_based"

    [[plugins]]
    [plugins.env_affinity_selector]
    enable = true
    affinity_keys = ["REGION", "AZ"]
    fallback_selector = "error"
```

### Deploy one frontend group per zone

[Frontend groups](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md) set `AZ` explicitly and do not depend on Pod topology labels. Replace the `frontend` section in the preceding example with the following values:

```yaml
frontend:
  enabled: false

frontendGroups:
  - name: az-a
    replicas: 1
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-a
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-a
  - name: az-b
    replicas: 1
    config: |
      heartbeat_env_vars = ["REGION", "AZ"]
    template:
      nodeSelector:
        topology.kubernetes.io/zone: az-b
      main:
        env:
          - name: REGION
            value: us-east
          - name: AZ
            value: az-b
```

Each frontend group has its own Service. Connect the clients in each zone to the Service of the frontend group in that zone.

### Verify region placement

After applying the configuration, create a table through a frontend in each environment and use `SHOW REGION` to verify where the new regions are placed. For more information, see [SHOW statement extensions](/reference/sql/show.md#extensions-to-show-statements).

## Best practices

- Use stable keys with few distinct values, such as `REGION` and `AZ`.
- Use `fallback_selector = "error"` when Regions must stay in the matching environment, and `"base_selector"` when table creation must succeed even if Regions are placed elsewhere.
- Use `load_based` as the `selector` to also balance the load within the matching environment.
