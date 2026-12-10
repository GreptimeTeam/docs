---
keywords: [GreptimeDB Enterprise, Kubernetes, remote compaction, Compactor, Metasrv, Helm]
description: Deploy remote Compactors on Kubernetes, host their Scheduler on Metasrv, and verify that a Region compaction ran remotely.
---

# Deploy Compactors on Kubernetes

A Datanode picks the SST files for a Region and submits the job to a Scheduler. The Scheduler chooses a registered Compactor, which reads and writes SSTs in object storage. Metasrv relays the result to the submitting Datanode, which updates the Region manifest.

This guide uses a cluster named `basic` in namespace `mycluster`. It requires an Enterprise build with Metasrv Scheduler discovery and a remote-compaction chart with Metasrv discovery ([helm-charts #473](https://github.com/GreptimeTeam/helm-charts/pull/473)). Start with an [Enterprise cluster](./installation.md) using shared object storage.

## Configure Metasrv and Datanodes

Append the following plugin to the existing Meta configuration (`meta.configData` in cluster Helm values). Preserve existing plugins and settings:

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
start_local_scheduler = true
bind_addr = "0.0.0.0:10099"
```

Use an Enterprise version that derives the Scheduler address from Metasrv's advertised gRPC host. Each Metasrv pod must advertise a host that Datanodes can reach on port 10099.

Append this plugin to the Datanode configuration (`datanode.configData`, or the corresponding [Datanode group](./configure-datanode-groups.md)). Datanodes use the Meta client addresses supplied by the Operator:

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

## Install the Compactors

Save the following as `remote-compaction.yaml`. This example installs a separate Helm release named `workers`; the database's Meta Service is `basic-meta:3002`. When installing via a cluster chart that bundles this version of the child chart, place the values under `greptimedb-remote-compaction`, set `enabled: true` there and omit `metasrvAddrs` to derive `<release>-meta:3002`.

```yaml
compactor:
  replicas: 2
  metasrvAddrs: ["basic-meta:3002"]
```

Supply the Enterprise Compactor image, license mount, and object storage configuration in `compactor-site.yaml`. Match the Datanodes' bucket or container, root prefix and endpoint, and grant the Compactors access to the same files. The Scheduler must be able to reach each Compactor's advertised gRPC address (default port 19071).

If you use cluster self-monitoring, look up the ConfigMap mounted by the Datanode's Vector sidecar. In the following output, find the Vector configuration mount and its corresponding ConfigMap under `Volumes`:

```shell
kubectl -n mycluster describe pod basic-datanode-0
```

Add these settings under `compactor` in `remote-compaction.yaml`, replacing the placeholder with that name:

```yaml
  monitoring:
    enabled: true
    existingVectorConfigMap: <vector-configmap-name>
```

Render the chart and check that the Compactor receives `--metasrv-addrs=basic-meta:3002`. Then install it:

```shell
helm template workers greptime/greptimedb-remote-compaction \
  -n mycluster -f compactor-site.yaml -f remote-compaction.yaml | grep -- --metasrv-addrs
helm upgrade --install workers greptime/greptimedb-remote-compaction \
  -n mycluster -f compactor-site.yaml -f remote-compaction.yaml
kubectl -n mycluster rollout status deployment/workers-compactor
```

## Verify remote execution

For a test table, enable remote compaction at creation:

```sql
CREATE TABLE remote_compaction_probe (
  ts TIMESTAMP(3) TIME INDEX,
  v BIGINT
) WITH (
  'compaction.type' = 'twcs',
  'compaction.twcs.remote_compaction' = 'true'
);
```

Insert several batches with overlapping time ranges and run `ADMIN FLUSH_TABLE('remote_compaction_probe')` after each batch. Run `ADMIN COMPACT_TABLE('remote_compaction_probe')` when multiple SSTs exist. Query the table before and after compaction to verify the row count. Match the job ID in a Metasrv `Dispatched remote job` log with the Compactor's success message.

With cluster self-monitoring, use the **Remote Compactor** row in the Grafana cluster dashboard to check dispatch and execution.
