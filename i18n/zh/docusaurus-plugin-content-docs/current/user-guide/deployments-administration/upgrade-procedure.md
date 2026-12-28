---
keywords: [升级步骤, 单机版升级, 集群升级, 滚动升级, 回滚, Helm 升级, 备份]
description: 升级开源版 GreptimeDB 单机版和集群的操作步骤，包括备份、兼容性检查、命令、升级顺序、验证和回滚。
---

# 升级步骤

本文介绍如何升级单机版实例和集群。Metasrv 和 Frontend 都有至少两个副本时，集群在滚动升级期间保持在线。Datanode 重启时，对其上 Region 的读写会失败或等待，直到 Region 重新打开，因此客户端需要配置重试。

## 准备工作

1. **检查兼容性。** 阅读[版本升级](/user-guide/deployments-administration/upgrade.md)中当前版本之后、直到目标版本为止的各版本变更。完成[升级检查清单](/user-guide/deployments-administration/upgrade.md#升级检查清单)，并更新受破坏性变更影响的配置文件、查询和客户端。
2. **记录当前状态。** 验证和回滚时需要用到以下信息：

   ```sql
   SELECT version();
   SHOW DATABASES;
   ```

   ```bash
   helm -n greptimedb list
   helm -n greptimedb get values mycluster > values-before-upgrade.yaml
   ```

   另外记录几张重要表在一段固定历史时间范围内的行数。
3. **备份。** 回滚依赖这份备份：
   - 集群：生成[元数据快照](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)和[数据备份](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md)。
   - 单机版：停止实例后复制数据目录，或为磁盘卷创建快照，参见[升级单机版](#升级单机版)。
4. **演练。** 用备份恢复出一份副本，先升级副本，并运行主要查询。
5. 为客户端配置带退避的失败重试。

## 升级单机版

单机版实例在重启期间不可用。

### 二进制或 Docker

1. 停止写入，然后使用 `SIGTERM` 停止 GreptimeDB，例如执行 `systemctl stop` 或 `docker stop`。
2. 在实例停止时复制数据目录。如果数据文件在对象存储中，数据目录包含元数据和 WAL，此时需要同时备份数据目录和 bucket 中对应的前缀。

   ```bash
   cp -a /var/lib/greptimedb /backup/greptimedb-before-upgrade
   ```

3. 替换二进制文件或镜像版本，使用原来的数据目录和配置文件启动新版本：

   ```bash
   greptime standalone start --config-file /etc/greptimedb/standalone.toml
   ```

4. [验证升级结果](#验证升级结果)，然后恢复写入。

### Helm

为磁盘卷创建快照，将 `standalone-values.yaml` 中的 `image.tag` 改为目标版本，然后应用。`<chart-version>` 为已安装的 Chart 版本，可通过 `helm list` 查看。不指定 `--version` 时，Helm 会同时将 Chart 升级到最新版本：

```bash
helm upgrade greptimedb greptime/greptimedb-standalone \
  --version <chart-version> \
  --namespace greptimedb --values standalone-values.yaml
kubectl -n greptimedb get pods --watch
```

## 使用 GreptimeDB Operator 升级集群

1. 如果新的集群 Chart 要求更高版本的 Operator，先升级 [GreptimeDB Operator](/user-guide/deployments-administration/deploy-on-kubernetes/greptimedb-operator-management.md)。
2. 将 `values.yaml` 中的 `image.tag` 改为目标版本。如果为某个组件或 [Frontend 组](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md)单独设置了 `image`，也要一并修改。同时删除目标版本不再支持的配置项。
3. 比较渲染结果与正在运行的资源。除非需要同时升级 Chart，否则 `<chart-version>` 使用 `helm list` 显示的已安装版本。不指定 `--version` 时，Helm 使用最新版本：

   ```bash
   helm repo update
   helm template mycluster greptime/greptimedb-cluster \
     --version <chart-version> \
     --namespace greptimedb --values values.yaml \
     | kubectl diff -f -
   ```

4. 如果启用了 [GC](/user-guide/deployments-administration/manage-data/gc.md)，先开启[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md#管理维护模式)，避免 Metasrv 与 Datanode 版本不一致时运行 GC。然后应用配置：

   ```bash
   helm upgrade mycluster greptime/greptimedb-cluster \
     --version <chart-version> \
     --namespace greptimedb --values values.yaml
   ```

5. 观察升级过程。Operator 依次升级 Metasrv、Datanode、Frontend 和 Flownode，前一个组件就绪后才升级下一个：

   ```bash
   kubectl -n greptimedb get pods --watch
   kubectl -n greptimedb get greptimedbclusters.greptime.io mycluster
   ```

   如果启用了 Region failover，Operator 会在 Datanode 重启期间开启维护模式，全部 Datanode 升级完成后关闭。如果没有启用 Region failover，升级完成后需要手动关闭第 4 步开启的维护模式。

6. 集群状态恢复为 `Running` 后，[验证升级结果](#验证升级结果)。

## 不使用 Operator 升级集群

每次只升级一个进程。等待 `/health` 返回 `200`，并且节点出现在 `information_schema.cluster_info` 中，再升级下一个。

1. 在 Metasrv leader 上开启[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md)，防止 Datanode 重启时触发 Region failover：

   ```bash
   curl -X POST 'http://<metasrv-leader>:4000/admin/maintenance/enable'
   curl 'http://<metasrv-leader>:4000/admin/maintenance/status'
   ```

   如果返回 HTTP `503` 和 `The requested meta node is not leader`，将请求发送到另一个 Metasrv。
2. 升级 Metasrv。
3. 升级 Datanode。
4. 升级 Frontend。
5. 升级 Flownode。
6. 按下一节的方法确认所有节点都已运行目标版本，然后在 leader 上关闭维护模式：

   ```bash
   curl -X POST 'http://<metasrv-leader>:4000/admin/maintenance/disable'
   ```

## 验证升级结果

1. 检查每个节点的版本。单机版执行 `SELECT version();`。

   ```sql
   SELECT peer_type, peer_hostname, peer_addr, version, active_time
   FROM information_schema.cluster_info
   ORDER BY peer_type, peer_addr;
   ```

   停止的 Frontend 和 Flownode 最多在表中保留 24 小时，因此升级中被替换的 Pod 可能仍以旧版本出现，只需检查正在运行的节点。在 Kubernetes 上，可以用 `peer_hostname` 对照当前的 Pod，或者直接列出 Pod 的镜像：

   ```bash
   kubectl -n greptimedb get pods \
     -o custom-columns='NAME:.metadata.name,IMAGE:.spec.containers[0].image'
   ```

2. 检查每个 Region 是否都有正常的 leader。集群健康时，以下查询不返回任何行：

   ```sql
   SELECT region_id, peer_id, status
   FROM information_schema.region_peers
   WHERE is_leader = 'Yes' AND (peer_id IS NULL OR status != 'ALIVE');
   ```

3. 与之前记录的行数进行比较，运行主要查询，并写入和读取一条测试数据。
4. 确认写入速率、错误率和延迟恢复到升级前的水平，并且没有[告警](/user-guide/deployments-administration/monitoring/alerts.md)触发。

新版本运行满一个完整的业务周期之后，再删除备份。

## 回滚

新版本可能写入旧版本无法读取的元数据和数据文件。在同一份数据上启动旧版本之前，先查看发行说明和这两个版本之间的[版本变更](/user-guide/deployments-administration/upgrade.md#各版本的破坏性变更)。如果其中没有说明支持降级，请恢复升级前的备份。

### 单机版

1. 停止向实例写入数据的应用和采集端。升级之后写入的数据不在备份中，如需保留，在实例仍在运行时使用 [Export/Import V2](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md) 导出。
2. 停止实例。
3. 将数据目录的副本或磁盘卷快照恢复到新的目录或磁盘卷。如果数据文件在对象存储中，同时恢复备份的 bucket 前缀。
4. 使用旧版本启动恢复后的数据，再导入之前导出的数据。

### 集群

按与升级相反的顺序回滚：Flownode、Frontend、Datanode，最后是 Metasrv。新版本 Frontend 可能向旧版本 Datanode 发送后者不支持的请求。

Operator 总是按升级顺序更新各组件。分三步回滚，使顺序与升级相反。如果启用了 [GC](/user-guide/deployments-administration/manage-data/gc.md)，每一步之前都要开启[维护模式](/user-guide/deployments-administration/maintenance/maintenance-mode.md#管理维护模式)，因为 Operator 更新完 Datanode 后可能将其关闭。第 3 步完成后再关闭维护模式。

1. 保持 `image.tag` 为新版本，单独为 Frontend 和 Flownode 指定旧版本镜像，然后应用配置：

   ```yaml
   image:
     tag: "<new-version>"
   frontend:
     podTemplate:
       main:
         image: docker.io/greptime/greptimedb:<previous-version>
   flownode:
     podTemplate:
       main:
         image: docker.io/greptime/greptimedb:<previous-version>
   ```

   如果使用 Frontend 组，不设置 `frontend`，而是为每个组指定镜像。没有单独设置镜像的组使用 `image.tag`：

   ```yaml
   frontendGroups:
     - name: read
       template:
         main:
           image: docker.io/greptime/greptimedb:<previous-version>
   ```

2. Frontend 和 Flownode 就绪后，用同样的方式将 `datanode.podTemplate.main.image` 设为旧版本镜像，然后应用配置。

3. Datanode 就绪后，按 `values-before-upgrade.yaml` 恢复 `image.tag` 和各组件的 `image`。如果上面的镜像设置只是为回滚添加的，将其删除，然后再次应用配置。Operator 随后更新 Metasrv。

不使用 Operator 时，先开启维护模式，按相反顺序替换各节点，再关闭维护模式。

如果集群无法以旧版本启动，按照[从元数据快照恢复集群](/user-guide/deployments-administration/manage-metadata/restore-cluster-from-metadata.md)恢复元数据快照，或将数据备份恢复到新的集群。
