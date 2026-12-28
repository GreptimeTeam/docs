---
keywords: [Kubernetes deployment, Operator pattern, automated management, cluster deployment, standalone instance, private cloud, public cloud]
description: Overview of deploying GreptimeDB on Kubernetes, including cluster installation, upgrades, and monitoring.
---

# Deploy GreptimeDB on Kubernetes

The deployment process for GreptimeDB Enterprise on Kubernetes is almost the same as the open-source version.
This chapter focuses on the specific deployment configurations and features of the enterprise version.

## Installation

See [Install GreptimeDB Enterprise](./installation.md) to obtain the image, configure the license, and start a cluster with Helm.

To separate workloads onto different Datanodes, see [Configure Datanode Groups](./configure-datanode-groups.md).

The [`greptimedb-remote-compaction` chart](https://github.com/GreptimeTeam/helm-charts/tree/main/charts/greptimedb-remote-compaction) is available in the same Helm repository as the cluster chart. After adding the `greptime` repository, use `greptime/greptimedb-remote-compaction` to [deploy Compactors](./remote-compaction.md) that run Region compaction jobs.

## Upgrade

See [Upgrade GreptimeDB Enterprise](./upgrade.md) for the checks before an upgrade, the upgrade steps, verification, and rollback.

