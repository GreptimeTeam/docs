---
keywords: [升级 GreptimeDB 企业版, Helm 升级, GreptimeDB Operator, 许可证, 企业版 Dashboard, 回滚, Metasrv 维护模式]
description: 在 Kubernetes 上升级 GreptimeDB 企业版和企业版 Dashboard 的步骤，包括升级前检查、验证和回滚。
---

# 升级 GreptimeDB 企业版

GreptimeDB 企业版的升级流程与开源版的[升级步骤](/user-guide/deployments-administration/upgrade-procedure.md)一致。本文介绍如何升级[通过 Helm 安装](./installation.md)的企业版集群，示例中的 release 名称和命名空间均为 `greptimedb`。

Metasrv 和 Frontend 都有至少两个副本时，集群在滚动升级期间保持在线。Datanode 重启时，对其上 Region 的读写会失败或等待，直到 Region 重新打开。

## 准备工作

1. 联系 Greptime 获取目标版本的镜像 tag，并确认是否需要更新[许可证](./installation.md#配置许可证)。
2. 阅读当前版本之后、直到目标版本为止的各企业版发布说明。侧边栏的**发布说明**列出了所有版本，可以从[最新版本](/enterprise/release-notes/release-26_05.md)开始。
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
5. 用备份恢复出一个测试集群，在测试集群上演练升级。测试集群的许可证请联系 Greptime 获取。
6. 为客户端配置带退避的失败重试。

<AnchorAlias id="直接升级" />

## 使用 GreptimeDB Operator 升级集群

1. 如果新版集群 chart 有要求，先升级 [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md)。
2. 将 `greptimedb-cluster-values.yaml` 中的 `image.tag` 改为目标版本：

   ```yaml
   image:
     registry: <registry>
     repository: <repository>
     tag: <new-tag>
   ```

   如果为单个组件、[Datanode 组](./configure-datanode-groups.md)或 [Frontend 组](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md)设置了 `image`，也要一并修改。
3. 如果启用了 [GC](/user-guide/deployments-administration/manage-data/gc.md)，先开启[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md#管理维护模式)，避免 Metasrv 与 Datanode 版本不一致时运行 GC。然后应用配置。除非需要同时升级 Chart，否则 `<chart-version>` 使用 `helm list` 显示的已安装版本。不指定 `--version` 时，Helm 使用最新版本：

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

   如果启用了 Region failover，Operator 会在 Datanode 重启期间开启维护模式，全部 Datanode 升级完成后关闭。如果没有启用 Region failover，升级完成后需要手动关闭第 3 步开启的维护模式。
5. 如果部署了[远程 Compactor](./remote-compaction.md)，将 `workers.yaml` 中的 `compactor.image.tag` 改为相同版本，并升级对应的 release。

<AnchorAlias id="不使用-greptimedb-operator-升级集群" />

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
2. 按照[验证升级结果](/user-guide/deployments-administration/upgrade-procedure.md#验证升级结果)检查 Region Leader、查询和写入。
3. 登录企业版 Dashboard，确认集群状态和监控数据正常显示。

## 回滚

在同一份数据上启动旧版本之前，请与 Greptime 确认这两个版本之间支持降级；不支持时，恢复升级前的备份。

按与升级相反的顺序回滚：先 Flownode 和 Frontend，再 Datanode，最后 Metasrv。不按这个顺序时，回滚完成之前请求可能失败。Operator 总是按升级顺序更新组件，因此回滚分三步进行。旧版本镜像以 `values-before-upgrade.yaml` 中的设置为准。如果启用了 [GC](/user-guide/deployments-administration/manage-data/gc.md)，每一步之前都要开启[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md#管理维护模式)，因为 Operator 更新完 Datanode 后可能将其关闭。第 3 步完成后再关闭维护模式。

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

   如果使用 Frontend 组，不设置 `frontend`，而是为每个组指定镜像。没有单独设置镜像的组使用 `image.tag`：

   ```yaml
   frontendGroups:
     - name: read
       template:
         main:
           image: <registry>/<repository>:<previous-tag>
   ```

2. Frontend 和 Flownode 就绪后，将 `datanode.podTemplate.main.image` 改为旧版本镜像；如果使用 Datanode 组，为 `datanodeGroups` 中的每一项设置 `template.main.image`。然后应用配置。

3. Datanode 就绪后，将 `image.tag` 和各组件的 `image` 恢复为 `values-before-upgrade.yaml` 中的值。如果某些镜像设置只是为回滚添加的，将其删除，然后再次应用配置。Operator 随后更新 Metasrv。

执行 `cluster_info` 查询，确认所有节点都已回到旧版本。

如果集群无法以旧版本启动，请按照[回滚集群](/user-guide/deployments-administration/upgrade-procedure.md#集群)恢复元数据或数据备份。
