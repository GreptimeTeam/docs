---
keywords: [升级 GreptimeDB 企业版, Helm 升级, GreptimeDB Operator, 许可证, 企业版 Dashboard, 回滚, Metasrv 维护模式]
description: 在 Kubernetes 上升级 GreptimeDB 企业版和企业版 Dashboard 的步骤，包括升级前检查、验证和回滚。
---

# 升级 GreptimeDB 企业版

GreptimeDB 企业版的升级流程与开源版的[升级步骤](/user-guide/deployments-administration/upgrade-procedure.md)一致。本文介绍如何升级[通过 Helm 安装](./installation.md)的企业版集群，示例中的 release 名称和命名空间均为 `greptimedb`。

Metasrv 和 Frontend 都有至少两个副本时，集群在滚动升级期间继续提供读写服务。

## 准备工作

1. 向 Greptime 获取目标版本的镜像 tag，并确认[许可证](./installation.md#配置许可证)适用于该版本。版本高于许可证允许的范围时，Metasrv 在启动时退出。
2. 阅读当前版本之后、直到目标版本为止的各企业版[发布说明](/enterprise/release-notes/release-26_05.md)。
3. 保存当前配置和各节点版本，验证和回滚时需要用到：

   ```bash
   helm -n greptimedb get values greptimedb > values-before-upgrade.yaml
   ```

   ```sql
   SELECT peer_type, peer_addr, version, node_status
   FROM information_schema.cluster_info
   ORDER BY peer_type, peer_addr;
   ```

4. 备份[元数据](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)和[数据](/enterprise/deployments-administration/backup.md)。
5. 用备份恢复出一个测试集群，在测试集群上演练升级。如果许可证限定了 Kubernetes 集群、命名空间或 Helm release，需要为测试集群单独申请许可证。

## 使用 GreptimeDB Operator 升级集群

1. 如果新版集群 chart 有要求，先升级 [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md)。
2. 将 `greptimedb-cluster-values.yaml` 中的 `image.tag` 改为目标版本：

   ```yaml
   image:
     registry: <registry>
     repository: <repository>
     tag: <new-tag>
   ```

   如果为某个组件或 [Datanode 组](./configure-datanode-groups.md)单独设置了 `image`，也要一并修改。
3. 应用配置。除非需要同时升级 Chart，否则 `<chart-version>` 使用 `helm list` 显示的已安装版本。不指定 `--version` 时，Helm 使用最新版本：

   ```bash
   helm upgrade greptimedb \
     oci://greptime-registry.cn-hangzhou.cr.aliyuncs.com/charts/greptimedb-cluster \
     --version <chart-version> \
     -n greptimedb --values greptimedb-cluster-values.yaml
   ```

4. 观察升级过程。Operator 依次升级 Metasrv、Datanode、Frontend 和 Flownode，等一个组件就绪后再升级下一个：

   ```bash
   kubectl -n greptimedb get pods --watch
   kubectl -n greptimedb get greptimedbclusters.greptime.io greptimedb
   ```

   Operator 在升级期间如何使用维护模式，参见[使用 GreptimeDB Operator 升级集群](/user-guide/deployments-administration/upgrade-procedure.md#使用-greptimedb-operator-升级集群)。
5. 如果部署了[远程 Compactor](./remote-compaction.md)，将 `workers.yaml` 中的 `compactor.image.tag` 改为相同版本，并升级对应的 release。

## 不使用 Operator 升级集群

先开启 [Metasrv 维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md#管理维护模式)，再逐个升级组件，所有节点恢复健康后关闭维护模式。维护模式期间，Region Failover 和 Auto Balancing 暂停触发。命令和升级顺序参见[不使用 Operator 升级集群](/user-guide/deployments-administration/upgrade-procedure.md#不使用-operator-升级集群)。

## 升级企业版 Dashboard

Dashboard 是独立的 Helm release。将 `dashboard-values.yaml` 中的 `image.tag` 改为 Greptime 提供的、与目标数据库版本配套的版本，然后应用配置：

```bash
helm upgrade greptimedb-enterprise-dashboard \
  oci://greptime-registry.cn-hangzhou.cr.aliyuncs.com/charts/greptimedb-enterprise-dashboard \
  --version <chart-version> \
  -n greptimedb --values dashboard-values.yaml
```

该 chart 不创建持久卷。请在 `provisionedInstances` 中定义要管理的实例，Pod 重建后 Dashboard 会重新加载这些实例。

## 验证升级结果

1. 再次执行 `cluster_info` 查询，确认所有节点都是目标版本。
2. 检查 Metasrv 日志中是否有许可证错误：

   ```bash
   kubectl -n greptimedb logs -l app.greptime.io/component=greptimedb-meta \
     --all-containers --tail=-1 | grep -i license
   ```

3. 按照[验证升级结果](/user-guide/deployments-administration/upgrade-procedure.md#验证升级结果)检查 Region Leader、查询和写入。
4. 登录企业版 Dashboard，确认集群状态和监控数据正常显示。

## 回滚

在同一份数据上启动旧版本之前，请与 Greptime 确认这两个版本之间支持降级；不支持时，恢复升级前的备份。

Frontend 和 Flownode 必须先于 Datanode 回到旧版本，而 Operator 总是先更新 Datanode，因此回滚分两步进行。旧版本镜像以 `values-before-upgrade.yaml` 中的设置为准。

1. 其他组件保持新版本，为 Frontend 和 Flownode 指定旧版本镜像，并应用配置：

   ```yaml
   image:
     tag: <new-tag>
   frontend:
     podTemplate:
       main:
         image: <registry>/<repository>:<previous-tag>
   flownode:
     podTemplate:
       main:
         image: <registry>/<repository>:<previous-tag>
   ```

2. Frontend 和 Flownode 就绪后，将 `image.tag` 以及升级时改过的各组件和 Datanode 组的 `image` 恢复为旧版本。如果 Frontend 和 Flownode 的镜像设置只是为回滚添加的，将其删除，然后再次应用配置。

执行 `cluster_info` 查询，确认所有节点都已回到旧版本。

如果集群无法以旧版本启动，请按照[回滚集群](/user-guide/deployments-administration/upgrade-procedure.md#集群)恢复元数据或数据备份。
