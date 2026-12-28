---
keywords: [enterprise, cluster, read replica, leader region, follower region]
description: Overview and how-tos of read replica feature in GreptimeDB Enterprise.
---

# Read Replica

Read Replica is a key feature in GreptimeDB's Enterprise Cluster Edition, designed to enhance the overall read-write performance and scalability of the database system.

In the Read Replica mechanism, clients write data to the Leader Region, which then synchronizes the data to Follower Regions. Follower Regions serve as read-only replicas of the Leader Region. Since Leader and Follower Regions are deployed on different Datanode nodes, read and write requests are effectively isolated, preventing resource contention and delivering a smoother experience:

<p align="center">
    <img src="/read-replica-overview.png" alt="read-replica-overview" width="600"/>
</p>

:::tip NOTE
The Read Replica feature is exclusive to the GreptimeDB Enterprise Cluster Edition.
:::

<AnchorAlias id="principles" />
<AnchorAlias id="data-synchronization" />
<AnchorAlias id="data-read" />

## Data Freshness

Read replicas use the same data files in object storage as the Leader Region, so adding a replica does not copy the table data. Queries on a read replica return the most recent writes, including data that has not been flushed yet. Reading this data places a small load on the Leader Region.

## Adding Read Replicas

Adding a Read Replica is as simple as executing one SQL command:

```sql
ADMIN ADD_TABLE_FOLLOWER(<table_name>, <follower_datanodes>)
```

This is the function in GreptimeDB for adding Read Replicas. The parameters are:

- `table_name`: The name of the table to add Read Replicas to.
- `follower_datanodes`: A comma-separated list of Datanode IDs where Follower Regions should be placed.

Next is an example to illustrate steps to add Read Replicas to a table.

First start a GreptimeDB Enterprise Cluster with 3 Datanodes. Then create a table:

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

Through the `information_schema`, we can find the Regions' information:

```sql
SELECT table_name, region_id, peer_id, is_leader FROM information_schema.region_peers WHERE table_name = 'foo';

+------------+---------------+---------+-----------+
| table_name | region_id     | peer_id | is_leader |
+------------+---------------+---------+-----------+
| foo        | 4402341478400 |       1 | Yes       |
| foo        | 4402341478401 |       2 | Yes       |
+------------+---------------+---------+-----------+
```

This shows two Leader Regions on Datanodes 1 and 2.

Then to add Read Replicas:

```sql
ADMIN ADD_TABLE_FOLLOWER('foo', '0,1,2');
```

After the Read Replicas are added, find the Regions' information again:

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

Now, Follower Regions can be found on Datanodes 0 and 1.

## Using Read Replicas

Clients can specify whether to read from Read Replicas like this (for JDBC connections):

```sql
-- Directly read from the Follower Regions (errors if none exist):
SET READ_PREFERENCE='follower';

-- Prefer Follower Regions, fallback to Leader Regions if unavailable (won't error out if there're no Follower Regions):
SET READ_PREFERENCE='follower_preferred';

-- Directly read from the Leader Regions:
SET READ_PREFERENCE='leader';
```

We still use the table in the above example to show the reads from Follower Replicas. First insert some data:

```sql
INSERT INTO foo (ts, i, s) VALUES (1, -1, 's1'), (2, 0, 's2'), (3, 1, 's3');
```

Set the read preference to "follower" only:

```sql
SET READ_PREFERENCE='follower';
```

Read the data:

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

How to verify the reads are really executed by Follower Replicas? We can use the `EXPLAIN ANALYZE`:

```sql
EXPLAIN ANALYZE SELECT * FROM foo ORDER BY ts;
```

A non-zero "`other_ranges`" in the output confirms that Follower Region does handle the reads. If using the `VERBOSE` mode:

```sql
EXPLAIN ANALYZE VERBOSE SELECT * FROM foo ORDER BY ts;
```

There is more detailed output like this:

```plaintext
extension_ranges: [LeaderMemtableRange{leader: Peer { id: 1, addr: "192.168.50.189:14101" }, num_rows: 2, time_range: (1::Millisecond, 2::Millisecond)
```

Which can't be found if the reads are executed by Leader Replicas.
