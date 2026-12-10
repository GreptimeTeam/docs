---
keywords: [GreptimeDB Enterprise, Kubernetes, remote compaction, Compactor, Metasrv, Helm]
description: Deploy remote Compactors on Kubernetes, host their Scheduler on Metasrv, and verify that a Region compaction ran remotely.
---

# Deploy Compactors on Kubernetes

This example adds Compactors to an [Enterprise cluster](./installation.md) with shared object storage. Replace `basic` and `mycluster` with your cluster name and namespace.

## Enable remote scheduling

Append this block to both `meta.configData` and `datanode.configData` in the cluster Helm values, then upgrade the cluster release. If you configure Datanodes by [group](./configure-datanode-groups.md), apply it to each submitting group.

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

## Install the Compactors

Use the remote-compaction chart with Metasrv discovery. Configure the Compactor image, license and the Datanodes’ object storage in `workers.yaml`. Set `cluster` to your existing database release name. The command installs a separate release named `workers` and points it at that database.

```shell
helm repo add greptime https://greptimeteam.github.io/helm-charts/
helm repo update greptime

cluster=basic
helm upgrade --install workers greptime/greptimedb-remote-compaction -n mycluster \
  -f workers.yaml --set-string "compactor.metasrvAddrs[0]=${cluster}-meta:3002"
kubectl -n mycluster rollout status deployment/workers-compactor
```

## Verify a remote job

Use a TWCS table created with `WITH ('compaction.twcs.remote_compaction' = 'true')`. The default is `false`, which keeps compaction on the Datanode.

When the table has SSTs eligible for compaction, match the job ID in the Metasrv `Dispatched remote job` log with the success log on a Compactor.

**Optional monitoring.** To collect Compactor logs and metrics, set `compactor.monitoring.enabled: true` and set `compactor.monitoring.existingVectorConfigMap` to the ConfigMap mounted by the Datanode Vector sidecar.
