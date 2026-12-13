---
keywords: [Kubernetes deployment, Operator pattern, automated management, cluster deployment, standalone instance, private cloud, public cloud]
description: Overview of deploying GreptimeDB on Kubernetes, including cluster installation, upgrades, and monitoring.
---

# Deploy GreptimeDB on Kubernetes

The deployment process for GreptimeDB Enterprise on Kubernetes is almost the same as the open-source version.
This chapter focuses on the specific deployment configurations and features of the enterprise version.

## Installation

To learn how to start GreptimeDB through Helm Chart, please see the [Install GreptimeDB](./installation.md) page.

The [`greptimedb-remote-compaction` chart](https://github.com/GreptimeTeam/helm-charts/tree/main/charts/greptimedb-remote-compaction) is available in the same Helm repository as the cluster chart. After adding the `greptime` repository, use `greptime/greptimedb-remote-compaction` to [deploy Compactors](./remote-compaction.md) that run Region compaction jobs.

## Upgrade

Please visit the [Upgrade GreptimeDB](./upgrade.md) page to learn how to upgrade GreptimeDB enterprise.

