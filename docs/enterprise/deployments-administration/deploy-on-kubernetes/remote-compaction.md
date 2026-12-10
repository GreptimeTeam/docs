---
keywords: [GreptimeDB Enterprise, Kubernetes, remote compaction, Compactor, Metasrv, Helm]
description: Deploy remote Compactors on Kubernetes, host their Scheduler on Metasrv, and verify that a Region compaction ran remotely.
---

# Deploy Compactors on Kubernetes

A Datanode picks the SST files for a Region and submits the job to a Scheduler. The Scheduler chooses a registered Compactor, which reads and writes SSTs in object storage. Metasrv relays the result to the submitting Datanode, which updates the Region manifest.

This guide uses a cluster named `basic` in namespace `mycluster`. It requires an Enterprise build with Metasrv Scheduler discovery and a remote-compaction chart that supports `scheduler.mode: metasrv` ([helm-charts #473](https://github.com/GreptimeTeam/helm-charts/pull/473)). Check the chart available in your Helm repository with `helm show values greptime/greptimedb-remote-compaction`. Start with an [Enterprise cluster](./installation.md) using shared object storage.

## Configure Metasrv and Datanodes

Append the following plugin to the existing Meta configuration (`meta.configData` in cluster Helm values). Preserve existing plugins and settings:

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
start_local_scheduler = true
bind_addr = "0.0.0.0:10099"
server_addr = "__SCHEDULER_POD_IP__:10099"
metasrv_addrs = ["basic-meta:3002"]
```

Metasrv already exposes its discovery endpoint on the `basic-meta` Service. Each Scheduler must advertise its own Pod IP on port 10099 so Datanodes can contact it. Every enabled Meta Pod can dispatch work, including followers. Allow Datanodes to reach the advertised addresses.

In the cluster Helm values, use the Operator's `POD_IP` to write each Pod's address into its configuration at startup. This example assumes an image with `/bin/sh`, `sed` and the Enterprise binary named by `TARGET_BIN` (or `greptime`). Leave `args` unset so the wrapper receives the Operator's usual arguments, including the license option.

```yaml
meta:
  podTemplate:
    main:
      command:
        - /bin/sh
        - -ec
        - |
          umask 077
          host=${POD_IP:?}
          case "$host" in *:*) host="[$host]";; esac
          sed "s/__SCHEDULER_POD_IP__/$host/g" /etc/greptimedb/config.toml > /tmp/metasrv.toml
          for arg do
            shift
            case "$arg" in
              /etc/greptimedb/config.toml) arg=/tmp/metasrv.toml;;
              --config-file=/etc/greptimedb/config.toml) arg=--config-file=/tmp/metasrv.toml;;
            esac
            set -- "$@" "$arg"
          done
          exec "${TARGET_BIN:-greptime}" "$@"
        - --
```

After rolling out the cluster values, check each Meta Pod's logs for `Remote job Scheduler is advertising` followed by that Pod's IP and port.

Append this plugin to the Datanode configuration (`datanode.configData`, or the corresponding [Datanode group](./configure-datanode-groups.md)). Datanodes use their existing Meta client endpoints:

```toml
[[plugins]]
[plugins.remote_job_scheduler]
enable = true
```

## Install the Compactors

Save the following as `remote-compaction.yaml`. This example installs a separate Helm release named `workers`; the database's Meta Service is `basic-meta:3002`. When installing via a cluster chart that bundles this version of the child chart, place the values under `greptimedb-remote-compaction`, set `enabled: true` there and omit `metasrvAddrs` to derive `<release>-meta:3002`.

```yaml
scheduler:
  mode: metasrv
compactor:
  replicas: 2
  metasrvAddrs: ["basic-meta:3002"]
  monitoring:
    enabled: true
    existingVectorConfigMap: vector-config
```

Supply the Enterprise Compactor image, license mount, and object storage configuration in `compactor-site.yaml`. Match the Datanodes' bucket or container, root prefix and endpoint, and grant the Compactors access to the same files. The Scheduler must be able to reach each Compactor's advertised gRPC address (default port 19071).

With cluster self-monitoring enabled, set `existingVectorConfigMap` to the ConfigMap mounted by the Datanodes' Vector sidecars in the same namespace. Use the cluster's Vector image if it is customized. The sidecar reads Compactor logs and scrapes its internal HTTP listener on port 4000.

```shell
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

Insert several batches with overlapping time ranges and run `ADMIN FLUSH_TABLE('remote_compaction_probe')` after each batch. Run `ADMIN COMPACT_TABLE('remote_compaction_probe')` when multiple SSTs exist. Query the **monitoring database** for completed work and executor capacity:

```sql
SELECT pod, timestamp, message FROM _gt_logs
WHERE namespace = 'mycluster'
  AND role = 'compactor'
  AND message LIKE 'Execute the compaction job%successfully'
ORDER BY timestamp DESC LIMIT 5;

SELECT pod, max(greptime_value) AS slots
FROM greptime_compactor_max_background_jobs
WHERE namespace = 'mycluster' AND greptime_timestamp > now() - INTERVAL '5 minutes'
GROUP BY pod;
```

Match the job ID in a Compactor success message with a Metasrv `Dispatched remote job` message. Query the workload database to verify the table's row count after compaction. If the Compactors report slots but no completed jobs, check the table options, whether the Datanode picked any files, and whether the Scheduler and Compactors registered their reachable addresses.

## Monitor remote compaction

On the cluster metrics dashboard, open **Remote Compactor**. These panels require a dashboard and component versions that expose the corresponding metrics. If a panel is empty, check the component's `/metrics` endpoint and the self-monitoring scrape configuration.

- **Datanode Dispatch Rate** and **Datanode Dispatch P95** show how often each Datanode submits a job and how long the request takes, grouped by RPC result (`greptime_datanode_remote_compaction_create_job_seconds`).
- **Scheduler Dispatch Results** shows whether a Compactor accepted the job (`greptime_remote_job_scheduler_dispatch_total`). A failure can indicate that no Compactor is available (`no_compactor`), discovery failed (`registry_error`), or the Scheduler failed to connect (`connect_error`) or submit the job (`execute_error`). If dispatch slows down, compare `find_compactor` and `execute_job` in **Scheduler Stage P95**. The process hosting the Scheduler exports both metrics. In this deployment, scrape the Metasrv pods.
- **Compactor Queue Wait P95** measures time in the Compactor’s local queue. After opening the region, the Compactor enqueues the job and records the wait until execution starts. **Compactor Job Stage P95** separates opening the region (`open_region`), merging SSTs (`merge`), and returning the result (`notify_result`).

Under **Flush and Compaction**, **Datanode Published Remote L0 Input Rows**, **Datanode Published Remote L0 Input Files**, and **Datanode Published Remote L0 Input Bytes** show the L0 input consumed per second. Each Datanode records these counters after it publishes the compaction result.

In the logs dashboard, enter the job ID in the search field. Select the `datanode` role for submission, `meta` for scheduler dispatch, or `compactor` for execution.
