---
keywords: [GreptimeDB Enterprise, Kubernetes, remote compaction, Compactor, Metasrv, Helm]
description: Deploy remote Compactors on Kubernetes, host their Scheduler on Metasrv, and verify that a Region compaction ran remotely.
---

# Deploy Compactors on Kubernetes

This example adds Compactors to an [Enterprise cluster](./installation.md) with shared object storage. Replace `basic` and `mycluster` with your cluster name and namespace.

## Enable Remote Scheduling

Append the following configuration to both `meta.configData` and `datanode.configData` in the cluster Helm values, then upgrade the cluster. The Metasrv leader hosts the Scheduler on port `10099` by default. Datanodes discover it through their existing Meta client and submit jobs. If you use [Datanode groups](./configure-datanode-groups.md), apply the configuration to each group that submits remote compaction jobs.

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

## Install the Compactors

In `workers.yaml`, configure the Compactor image and use the same object storage endpoint, bucket or container, and root path as the Datanodes. The example below mounts `greptimedb-license`, the Secret referenced in the [Enterprise Dashboard configuration example](./installation.md#deploy-enterprise-dashboard). Use the Secret name in the Compactors’ namespace and replace `<license-key>` with the key containing the license.

```yaml
compactor:
  replicas: 2
  volumes:
    - name: license
      secret:
        secretName: greptimedb-license
        items:
          - key: <license-key>
            path: current
  volumeMounts:
    - name: license
      mountPath: /greptime/license
      readOnly: true
```

Install a separate release named `workers` from the Greptime Helm repository:

```shell
helm repo add greptime https://greptimeteam.github.io/helm-charts/
helm repo update greptime

cluster=basic
helm upgrade --install workers greptime/greptimedb-remote-compaction --version 0.3.0 -n mycluster \
  -f workers.yaml --set-string "compactor.metasrvAddrs[0]=${cluster}-meta:3002"
kubectl -n mycluster rollout status deployment/workers-compactor
```

## Verify a Remote Job

Create a TWCS table with remote compaction enabled. By default, the Datanode runs compaction locally.

```sql
CREATE TABLE remote_compaction_probe (
  ts TIMESTAMP(3) TIME INDEX,
  v BIGINT
) WITH (
  'compaction.type' = 'twcs',
  'compaction.twcs.remote_compaction' = 'true'
);
```

Insert several batches of data, running `ADMIN FLUSH_TABLE('remote_compaction_probe')` after each batch to create SSTs. Then run `ADMIN COMPACT_TABLE('remote_compaction_probe')`. Find `Dispatched remote job <job-id> to <compactor>` in the Metasrv logs. Look for the same job ID in the Compactor log entry `Execute the compaction job '<job-id>' for region '<region-id>' successfully`.

**Optional monitoring.** With cluster self-monitoring enabled, set `compactor.monitoring.enabled` to `true` and `compactor.monitoring.existingVectorConfigMap` to the name of the ConfigMap mounted by the Datanodes’ Vector sidecars.
