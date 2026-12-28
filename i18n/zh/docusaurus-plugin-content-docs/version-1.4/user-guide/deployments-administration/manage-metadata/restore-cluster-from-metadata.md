---
keywords: [元数据恢复, 元数据快照, 灾难恢复, 待分配表 ID, 恢复模式, 表元数据修复, 回滚]
description: 从元数据快照恢复 GreptimeDB 集群的完整步骤，包括停止写入、恢复快照、设置待分配表 ID、修复表元数据、验证和回滚。
---

# 从元数据快照恢复集群

集群的元数据存储丢失或损坏时，按本文步骤从[元数据快照](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md)重建集群。恢复过程直接使用对象存储中已有的数据文件和 Kafka 中的 WAL，不需要重新导入数据。

本文适用于使用共享对象存储和 Remote WAL 的集群。如果集群使用对象存储 WAL，请先阅读[恢复元数据快照](/enterprise/deployments-administration/object-store-wal.md#恢复元数据快照)。Region 可能无法打开，尚未 flush 的写入可能丢失。

## 可以恢复的内容

快照保存的是生成时的状态。快照之后执行的 DDL 在恢复后的结果如下：

| 快照之后的变更 | 恢复后的结果 |
| --- | --- |
| 向已有表写入数据 | 数据保留，未 flush 的行会从 Kafka 回放 |
| 新增列 | 由表元数据修复恢复，列中的数据也保留 |
| 重命名表 | 表名变回旧名，需要重新执行重命名 |
| 删除表 | 表重新出现在列表中，需要再次删除 |
| 新建表 | 恢复后的集群中没有该表，需要重新建表，并从[数据备份](/user-guide/deployments-administration/disaster-recovery/export-import-v2.md)导入数据 |

每次批量执行 DDL（包括重分区）之后生成一份快照，可以减少恢复后需要补做的操作。

## 准备工作

准备以下内容：

- 最新的元数据快照文件，例如 `metadata_snapshot.metadata.fb`。
- 一个**全新的、空的**元数据存储：新的 etcd 集群，或新的 MySQL、PostgreSQL 数据库。旧存储保持不变，供回滚使用。
- 与集群版本相同的 `greptime` CLI，并且能够访问新的元数据存储。
- 能够访问 Metasrv 的 HTTP 端口（默认 `4000`）。

命令示例使用名为 `mycluster` 的集群，位于 `greptimedb` 命名空间，通过 `greptimedb-cluster` Helm Chart 部署。如果没有使用 Kubernetes，按相同顺序停止和启动各进程。

## 第 1 步：停止写入和 DDL

1. 停止向集群写入数据或执行 DDL 的应用和采集端。
2. 如果原 Metasrv 仍能响应，[暂停 Procedure Manager](/user-guide/deployments-administration/maintenance/prevent-metadata-changes.md)，等待执行中的 procedure 结束，再记录待分配表 ID。暂停请求必须发送到 Metasrv leader，其他副本会返回 HTTP `503` 和 `The requested meta node is not leader`。先找到 leader，转发它的端口，再暂停：

   ```sql
   SELECT peer_hostname, peer_addr
   FROM information_schema.cluster_info
   WHERE peer_type = 'METASRV' AND node_status LIKE '%"is_leader":true%';
   ```

   ```bash
   kubectl -n greptimedb port-forward pod/<leader-pod> 4000:4000
   curl -X POST 'http://localhost:4000/admin/procedure-manager/pause'
   ```

   已经受理的建表操作仍会继续分配表 ID。等待以下查询不再返回任何行：

   ```sql
   SELECT procedure_id, procedure_type, status
   FROM information_schema.procedure_info
   WHERE status IN ('Running', 'Retrying', 'PrepareRollback', 'RollingBack');
   ```

   然后读取待分配表 ID：

   ```bash
   curl 'http://localhost:4000/admin/sequence/table/next-id'
   ```

3. 如果原 Metasrv 无法响应，或者上述查询无法完成，列出对象存储中每个数据库的表目录。每张拥有独立数据文件的表都有一个以表 ID 命名的目录：

   ```bash
   aws s3 ls s3://<bucket>/<root>/data/greptime/public/
   ```

   然后按照[资源标识（ID）管理](/user-guide/deployments-administration/maintenance/sequence-management.md)计算待分配表 ID，使它大于原集群可能已分配的所有 ID。计算时需要加上文中说明的余量：Metric Engine 的逻辑表也占用表 ID，但没有自己的目录。

## 第 2 步：停止集群

停止所有组件，确保没有进程继续使用旧的元数据。在 `values.yaml` 中将副本数设为 `0` 并应用：

```yaml
frontend:
  replicas: 0
datanode:
  replicas: 0
meta:
  replicas: 0
# 启用了 Flownode 时设置
flownode:
  replicas: 0
```

```bash
helm upgrade mycluster greptime/greptimedb-cluster \
  --version <chart-version> --namespace greptimedb --values values.yaml
kubectl -n greptimedb get pods
```

确认集群的 Pod 全部退出后再继续。Datanode 的 PersistentVolumeClaim 会保留。

## 第 3 步：将快照恢复到空的后端

1. 检查快照中是否包含预期的表：

   ```bash
   greptime cli meta snapshot info \
       --file-path metadata_snapshot.metadata.fb \
       --inspect-key '__table_name*'
   ```

2. 将快照恢复到新的存储。以下示例使用 MySQL，其他后端以及从 S3 读取快照的命令参见[导入操作](/user-guide/deployments-administration/disaster-recovery/back-up-&-restore-meta-data.md#导入操作)。

   ```bash
   greptime cli meta snapshot restore \
       --store-addrs 'mysql://user:password@127.0.0.1:3306/greptimedb_meta_new' \
       --backend mysql-store \
       --file-path metadata_snapshot.metadata.fb
   ```

检查命令输出。如果目标存储非空，命令只打印一条警告，不恢复任何数据，退出码仍为 `0`。不要使用 `--force`，它会把快照与已有的键混在一起。请使用空的目标存储。

## 第 4 步：在新的后端上启动 Metasrv

将 `meta.backendStorage` 指向新的存储，并只启动**一个** Metasrv 副本。只有一个副本时，发往 Metasrv Service 的请求都会到达 leader。其他组件的副本数保持为 `0`：

```yaml
meta:
  replicas: 1
  backendStorage:
    mysql:
      host: mysql.example.internal
      port: 3306
      database: greptimedb_meta_new
      table: greptime_metakv
      credentials:
        existingSecretName: greptimedb-meta-db
```

如果没有使用 Helm，修改 [Metasrv 配置](/user-guide/deployments-administration/manage-metadata/configuration.md)中的 `backend` 和 `store_addrs`。

Metasrv 就绪后，转发它的 HTTP 端口：

```bash
kubectl -n greptimedb port-forward svc/mycluster-meta 4000:4000
```

## 第 5 步：设置待分配表 ID

原集群在快照之后创建的表已经占用了一部分 ID，新表不能重复使用这些 ID，否则会出现 `Region ... is corrupted` 错误。

1. 在元数据尚未一致期间，暂停 failover、禁止新的 DDL，并放宽 Region 的启动检查：

   ```bash
   curl -X POST 'http://localhost:4000/admin/maintenance/enable'
   curl -X POST 'http://localhost:4000/admin/procedure-manager/pause'
   curl -X POST 'http://localhost:4000/admin/recovery/enable'
   ```

2. 将当前值与第 1 步得到的值进行比较：

   ```bash
   curl 'http://localhost:4000/admin/sequence/table/next-id'
   ```

3. 如果第 1 步的值更大，执行以下命令设置；否则跳过，该接口只接受大于当前值的 ID：

   ```bash
   curl -X POST 'http://localhost:4000/admin/sequence/table/set-next-id' \
     -H 'Content-Type: application/json' \
     -d '{"next_table_id": 2048}'
   ```

4. 重启 Metasrv，重新转发端口，确认待分配表 ID 已更新，并且三种模式的状态没有变化：

   ```bash
   kubectl -n greptimedb rollout restart deployment/mycluster-meta
   kubectl -n greptimedb rollout status deployment/mycluster-meta

   curl 'http://localhost:4000/admin/sequence/table/next-id'
   curl 'http://localhost:4000/admin/maintenance/status'
   curl 'http://localhost:4000/admin/recovery/status'
   curl 'http://localhost:4000/admin/procedure-manager/status'
   ```

## 第 6 步：启动 Datanode 和 Frontend

先恢复 Datanode 的副本数，全部就绪后再恢复 Frontend。此时应用保持断开。

快照中的某些 Region 可能已在原集群中删除了数据。恢复模式允许 Datanode 在这种情况下启动，否则 Datanode 会因 `Empty region directory` 错误退出。

确认所有节点都已注册：

```sql
SELECT peer_id, peer_type, peer_addr, node_status
FROM information_schema.cluster_info;
```

## 第 7 步：修复表元数据

1. 恢复 Procedure Manager，并等待 10 秒，使设置在 Metasrv 上生效：

   ```bash
   curl -X POST 'http://localhost:4000/admin/procedure-manager/resume'
   ```

2. 修复所有表的元数据。该语句返回一个 procedure ID：

   ```sql no-run
   ADMIN reconcile_catalog();
   ```

3. 等待该 procedure 的状态变为 `Done`：

   ```sql no-run
   ADMIN procedure_state('<procedure-id>');
   ```

4. 找出没有修复成功的表。整体的 procedure 为 `Done` 时，单张表的 procedure 仍可能为 `Failed`：

   ```sql
   SELECT procedure_id, procedure_type, status
   FROM information_schema.procedure_info
   WHERE status = 'Failed';
   ```

   查询事件记录可以看到具体的表和失败原因。快照之后已删除的表会以 `Some regions are not opened` 失败，在第 8 步删除即可。

   ```sql
   SELECT table_name, table_id, procedure_error
   FROM greptime_private.events
   WHERE type = 'reconcile_table' AND procedure_state = 'Failed';
   ```

修复的具体范围参见[表元数据修复](/user-guide/deployments-administration/maintenance/table-reconciliation.md)。

## 第 8 步：验证和清理

1. 将表列表与 DDL 记录进行核对：

   ```sql
   SELECT table_schema, table_name, table_id
   FROM information_schema.tables
   WHERE table_schema NOT IN ('information_schema', 'pg_catalog')
   ORDER BY table_schema, table_name;
   ```

2. 查询重要表的最新数据，并将一段固定时间范围内的行数与记录进行比较。
3. 删除原集群中已经删除的表。
4. 重新执行快照之后的重命名和建表操作。从 Export/Import V2 备份导入单张表时，先用 `schema/ddl/<database>.sql` 中的语句建表，再导入它的数据文件。对 `data/<database>/` 下的每个分块目录各执行一次：

   ```sql no-run
   COPY <table> FROM 's3://<backup-bucket>/<backup-path>/data/<database>/<chunk>/<table>.parquet'
   WITH (FORMAT = 'parquet')
   CONNECTION (REGION = '<region>', ACCESS_KEY_ID = '<key>', SECRET_ACCESS_KEY = '<secret>');
   ```

   `import-v2` 按数据库导入。这里使用 `COPY`，避免向已有数据的 append-only 表写入重复行。

## 第 9 步：恢复服务

1. 关闭恢复模式和维护模式：

   ```bash
   curl -X POST 'http://localhost:4000/admin/recovery/disable'
   curl -X POST 'http://localhost:4000/admin/maintenance/disable'
   ```

2. 恢复 Metasrv 原有的副本数。如果使用 Flownode，同时启动 Flownode。
3. 重新接入应用和采集端。
4. 生成一份新的元数据快照，并将定时备份指向新的元数据存储。

## 回滚

- **第 6 步之前**：只有新的元数据存储发生了变化。停止 Metasrv，将 `meta.backendStorage` 指回旧存储；或者换一个空的后端，从第 3 步重新执行。如果第 1 步暂停过 Procedure Manager，暂停状态保存在旧存储中。集群重新使用旧存储运行后，向 Metasrv leader 发送 `POST /admin/procedure-manager/resume`，恢复 DDL。
- **第 6 步及之后**：Datanode 已使用恢复后的元数据打开 Region，第 8 步新建的表也占用了新的表 ID。如果某一步失败：
  1. 按第 1 步的方法暂停 Procedure Manager，并读取这次恢复的集群的待分配表 ID。如果无法读取，重新列出表目录并计算。
  2. 停止所有组件，再创建一个空的后端。
  3. 使用同一份或更早的快照从第 3 步重新执行。第 5 步使用历次得到的最大的待分配表 ID。
- **第 9 步之后**：不要再将集群指回旧的元数据存储，其中没有恢复之后新增的表和 Region 变更。

服务在新的元数据存储上稳定运行，并且备份成功之后，再删除旧存储。
