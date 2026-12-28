---
keywords: [企业版, 集群, 读副本, leader region, follower region]
description: GreptimeDB 企业版的读副本功能的概述, 原理, 和"如何".
---

# 读副本

读副本（Read Replica）是 GreptimeDB 企业集群版中的一项重要功能，旨在提高数据库系统的整体读写性能和可扩展性。在读副本功能中，客户端将数据写入 “Leader” Region。Leader Region 再将数据同步到 “Follower” Region。Follower Region 只提供读功能，是为 Leader Region 的读副本。Leader Region 和 Follower Region 分别部署在不同的 Datanode 节点上，可有效分隔读写请求对于系统资源的互相抢占，带来更平滑的整体读写体验：

<p align="center">
    <img src="/read-replica-overview.png" alt="read-replica-overview" width="600"/>
</p>

:::tip NOTE
读副本功能仅在企业集群版中存在。
:::

<AnchorAlias id="原理" />
<AnchorAlias id="数据同步" />
<AnchorAlias id="数据读取" />

## 数据新鲜度

读副本与 Leader Region 使用对象存储中相同的数据文件，增加读副本不会复制表数据。查询读副本可以读到最新写入的数据，包括尚未 flush 的数据；读取这部分数据会给 Leader Region 带来少量负载。

## 增加读副本

增加读副本很简单，一条 SQL 即可：

```sql
ADMIN ADD_TABLE_FOLLOWER(<table_name>, <follower_datanodes>)
```

调用 GreptimeDB 的增加读副本的函数，需要两个参数：

- table_name：表名；
- follower_datanodes：要放置 Follower Region 的 Datanode Id 列表，用逗号分隔。

下面用一个例子说明如何配置读副本。

首先启动一个有 3 个 Datanode 节点的 GreptimeDB 企业集群版，然后建表：

```sql
CREATE TABLE foo (
  ts TIMESTAMP TIME INDEX,
  i INT PRIMARY KEY,
  s STRING,
) PARTITION ON COLUMNS ('i') (
  i <= 0,
  i > 0,
);
```

通过 `information_schema`，我们可以看到这张表的 Region 相关信息：

```sql
SELECT table_name, region_id, peer_id, is_leader FROM information_schema.region_peers WHERE table_name = 'foo';

+------------+---------------+---------+-----------+
| table_name | region_id     | peer_id | is_leader |
+------------+---------------+---------+-----------+
| foo        | 4402341478400 |       1 | Yes       |
| foo        | 4402341478401 |       2 | Yes       |
+------------+---------------+---------+-----------+
```

可以看到，这张表有 2 个 Region，分别在 Datanode 1 和 2 上。

接下来就可以给这张表创建读副本了：

```sql
ADMIN ADD_TABLE_FOLLOWER('foo', '0,1,2');
```

读副本创建完，通过 `information_schema`，我们看到这张表已有 Follower Region 了：

```sql
SELECT table_name, region_id, peer_id, is_leader FROM information_schema.region_peers WHERE table_name = 'foo';

+------------+---------------+---------+-----------+
| table_name | region_id     | peer_id | is_leader |
+------------+---------------+---------+-----------+
| foo        | 4402341478400 |       1 | Yes       |
| foo        | 4402341478400 |       0 | No        |
| foo        | 4402341478401 |       2 | Yes       |
| foo        | 4402341478401 |       1 | No        |
+------------+---------------+---------+-----------+
```

两个 Follower Region 分别在 Datanode 1 和 2 上。

## 使用读副本

客户端如何选择是否读 Follower Region 呢？对于 JDBC 连接（MySQL 和 PostgreSQL 协议），可以执行以下 SQL：

```sql
-- 当前连接的读请求指向 Follower Region
-- 如果没有 Follower Region，会报错给客户端：
SET READ_PREFERENCE='follower'

-- 当前连接的读请求优先使用 Follower Region
-- 如果没有 Follower Region，则读请求 fallback 到 Leader Region（客户端不报错）：
SET READ_PREFERENCE='follower_preferred'

-- 当前连接的读请求指向 Leader Region：
SET READ_PREFERENCE='leader'
```

还是以上面创建的表为例。首先插入一些数据：

```sql
INSERT INTO foo (ts, i, s) VALUES (1, -1, 's1'), (2, 0, 's2'), (3, 1, 's3');
```

设置从 Follower Region 读取数据：

```sql
SET READ_PREFERENCE='follower';
```

查数据：

```sql
SELECT * FROM foo ORDER BY ts;

+----------------------------+------+------+
| ts                         | i    | s    |
+----------------------------+------+------+
| 1970-01-01 00:00:00.001000 |   -1 | s1   |
| 1970-01-01 00:00:00.002000 |    0 | s2   |
| 1970-01-01 00:00:00.003000 |    1 | s3   |
+----------------------------+------+------+
```

如何确定确实读到了 Follower Region 呢？可以使用 `EXPLAIN ANALYZE`：

```sql
EXPLAIN ANALYZE SELECT * FROM foo ORDER BY ts;
```

可以看到输出的结果中 "`other_ranges`" 大于 0。

若使用 `VERBOSE`：

```sql
EXPLAIN ANALYZE VERBOSE SELECT * FROM foo ORDER BY ts;
```

还有类似如下的输出：

```plaintext
extension_ranges: [LeaderMemtableRange{leader: Peer { id: 1, addr: "192.168.50.189:14101" }, num_rows: 2, time_range: (1::Millisecond, 2::Millisecond)
```

这在从 Leader Region 读时是没有的。

