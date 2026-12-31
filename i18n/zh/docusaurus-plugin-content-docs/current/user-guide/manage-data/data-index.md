---
keywords: [索引, 倒排索引, 跳数索引, 全文索引, 查询性能]
description: 了解 GreptimeDB 支持的各类索引，包括倒排索引、跳数索引和全文索引，以及如何合理使用这些索引来提升查询效率。
---

# 数据索引

索引让查询跳过不可能匹配的数据。本页介绍 GreptimeDB 的索引类型、各自适用的查询，以及如何为表添加索引。

## 概述

| 索引 | 适用的列 | 支持的条件 |
| --- | --- | --- |
| [倒排索引](#倒排索引) | 低基数列 | `=`、`IN`、范围比较、正则匹配 |
| [跳数索引](#跳数索引) | `trace_id` 等高基数列 | `=`、`IN` |
| [全文索引](#全文索引) | 日志内容等文本列 | 词项和短语搜索 |

索引是可选的，可以在建表时定义，也可以[之后添加](#修改索引)，Tag 列和 Field 列都支持。主键和时间索引决定数据的排序方式，参见 [GreptimeDB 如何存储和读取数据](/user-guide/deployments-administration/performance-tuning/design-table.md#greptimedb-如何存储和读取数据)。

## 索引类型

### 倒排索引

倒排索引记录列中每个不同的值出现在哪些行，适合经常用于过滤的低基数列，例如地域、状态码和日志级别。Tag 列不会自动建立倒排索引，查询经常按某个 Tag 过滤、而该列不在主键最前面时，可以为它添加。

示例：
```sql only=http,mysql
CREATE TABLE monitoring_data (
    host STRING INVERTED INDEX,
    `region` STRING PRIMARY KEY INVERTED INDEX,
    cpu_usage DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

高基数列使用[跳数索引](#跳数索引)，占用的内存和存储更少。

JSON2 也支持为显式声明 type hint 的子路径建立倒排索引，在路径类型后添加
`INVERTED INDEX` 即可：

```sql
CREATE TABLE indexed_logs (
    ts TIMESTAMP TIME INDEX,
    attrs JSON2 (
        service.name STRING INVERTED INDEX,
        http.status BIGINT INVERTED INDEX
    )
) WITH ('append_mode' = 'true');
```

<AnchorAlias id="skipping-index" />

### 跳数索引

跳数索引为每个数据块保存一个 Bloom filter。查询用 `=` 或 `IN` 过滤该列时，查询引擎会跳过不可能包含目标值的数据块。跳数索引的体积比倒排索引小，适合高基数列。`>`、`<` 等范围比较使用倒排索引。

**适用场景：**
- 数据分布稀疏的场景，例如日志中的 MAC 地址
- 在大规模数据集中查询出现频率较低的值

示例：
```sql only=http,mysql
CREATE TABLE sensor_data (
    `domain` STRING PRIMARY KEY,
    device_id STRING SKIPPING INDEX,
    temperature DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

跳数索引支持 `WITH` 选项：
* `type`: 索引类型，目前仅支持 `BLOOM` 类型。
* `granularity`: （适用于 `BLOOM` 类型）每个过滤器覆盖的数据块大小。粒度越小，过滤效果越好，但索引大小会增加。默认为 `10240`。
* `false_positive_rate`: （适用于 `BLOOM` 类型）错误识别块的概率。该值越低，准确性越高（过滤效果越好），但索引大小会增加。该值为介于 `0` 和 `1` 之间的浮点数。默认为 `0.01`。

例如：

```sql only=http,mysql
CREATE TABLE sensor_data (
    `domain` STRING PRIMARY KEY,
    device_id STRING SKIPPING INDEX WITH(type='BLOOM', granularity=1024, false_positive_rate=0.01),
    temperature DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

跳数索引支持 `=`、`IN`，以及用 `OR` 连接的等值条件。

JSON2 支持为显式声明 type hint 的子路径创建 Bloom filter 跳数索引。在路径类型
后添加 `SKIPPING INDEX`，也可以附加
`WITH (granularity = '8192', false_positive_rate = '0.01')`。这类索引可以
加速等值和 `IN` 过滤，但不能加速范围比较。示例见
[子路径跳数索引](/user-guide/logs/json2.md#子路径跳数索引)。

### 全文索引

全文索引把字符串列的内容切分为词项，按关键词、短语或模式搜索时，只读取可能匹配的数据。

**适用场景：**
- 文本内容搜索
- 模式匹配查询
- 大规模文本过滤

示例：
```sql only=http,mysql
CREATE TABLE logs (
    `message` STRING FULLTEXT INDEX,
    `level` STRING PRIMARY KEY,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

#### 配置选项

JSON2 也支持为显式声明 `STRING` type hint 的子路径创建 `FULLTEXT INDEX`。
两种后端及下列选项都适用于这些路径。详见
[子路径全文索引](/user-guide/logs/json2.md#子路径全文索引)。

在创建或修改全文索引时，您可以使用 `FULLTEXT INDEX WITH` 指定以下选项：

- `analyzer`：设置全文索引的语言分析器
  - 支持的值：`English`、`Chinese`
  - 默认值：`English`
  - 两种分析器使用相同的分词规则：词边界与 `matches_term` 一致，连续的 CJK 字符（汉字、平假名、片假名、韩文和注音符号）按相邻的两个字切分（bigram），单个 CJK 字符按单字索引。处理中文、日文和韩文都不需要切换分析器。

- `case_sensitive`：决定全文索引是否区分大小写
  - 支持的值：`true`、`false`
  - 默认值：`false`
  - 此设置不会改变 `matches_term` 或 `LIKE` 的匹配语义。`matches_term(lower(column), ...)` 和 `lower(column) LIKE ...` 仅在 `case_sensitive=false` 时可使用全文索引。

- `backend`：设置全文索引的后端实现
  - 支持的值：`bloom`、`inverted`。`tantivy` 是 `inverted` 的别名，`SHOW CREATE TABLE` 显示为 `tantivy`。
  - 默认值：`bloom`

- `positions`：（适用于 `inverted` 后端）索引是否记录每个词项在行内的位置，记录后短语查询可以直接由索引判定。参见[倒排后端的精确判定](#倒排后端的精确判定)。
  - 支持的值：`true`、`false`
  - 默认值：`false`
  - 要求 `case_sensitive = 'false'`。记录位置会使索引变大、构建变慢。
  - 对已有列开启 `positions` 后，`ADMIN BUILD_INDEX` 会为不带位置信息的 SST 文件重建索引。重建之前，这些文件上的短语查询仍需读取文本判断。

- `granularity`:（适用于 `bloom` 后端）每个 Bloom filter 覆盖的行数。粒度越小，在没有其他误判的情况下，稀疏词项的候选行通常越少，但索引越大，且误判导致行组被保留的可能性更高；粒度越大，索引越小，跳过不含该词项的行组也更可靠，而粒度增大到行组大小时，每个被保留的行组都要以整个行组作为候选行。参见[如何选择 granularity](#如何选择-granularity)。
  - 支持的值：正整数
  - 默认值：`10240`

- `false_positive_rate`:（适用于 `bloom` 后端）错误识别块的概率。该值越低，准确性越高（过滤效果越好），但索引大小会增加。该值为介于 `0` 和 `1` 之间的浮点数。
  - 支持的值：介于 `0` 和 `1` 之间的浮点数
  - 默认值：`0.01`

#### 如何选择 granularity

`bloom` 后端每 `granularity` 行（默认为 `10240` 行）写入一个 Bloom filter，并把这些行分词后的所有词元都加入该过滤器。只有当与某个行组重叠的所有过滤器都报告该词项不存在时，才会跳过这个行组。一个行组实际重叠多少个过滤器，取决于各过滤器在文件中的位置与该行组的相对关系。当 `max_row_group_row_count` 为默认的 `102400` 行、且过滤器与行组对齐时，默认粒度下一个行组包含 `10` 个过滤器。

词项存在与不存在时的行为不同：

- **词项存在**：包含该词项的过滤器会报告存在，该行组因此被保留。如果词项只出现在一个过滤器中，且没有其他过滤器误判，候选行约为一个 granularity，即该过滤器覆盖的范围：默认粒度下即 `10240` 行。如果还有别的过滤器也包含该词项，或出现误判，它们覆盖的候选行也会一并增加。如果词项出现在所有与该行组重叠的过滤器中，则整个行组都可能成为候选行。从候选范围解码出来的行仍可能包含与该词项不匹配的行。
- **词项不存在**：行组内 `n` 个过滤器各自有 `r` 的概率误判（`r` 即配置的 `false_positive_rate`），因此该行组被保留的概率约为 `1 - (1 - r)^n`。在默认配置 `r = 0.01`、`n = 10` 下，每个行组约有 9.6% 的概率被保留。

下面的合成测试对单个 SST 建立全文索引，该 SST 共 307200 行，按默认 `max_row_group_row_count` 组成 3 个行组，并设置 `false_positive_rate = 0.01`。词项存在的场景中，被查询的词项只出现在一个过滤器中；词项不存在的场景中，1000 个词项都不存在于该 SST 中，即 1000 次查询 × 3 个行组 = 3000 次行组检查：

| | `granularity = 10240`（默认） | `granularity = 102400` |
| --- | --- | --- |
| 词项存在且只出现在被保留行组的一个过滤器中时读取的行数 | 10240 | 102400 |
| 词项不存在时，未能跳过全部 3 个行组的查询计数（至少保留 1 个行组） | 211/1000（21.1%） | 26/1000（2.6%） |
| 词项不存在时，因误判未能跳过的行组检查计数 | 265/3000（8.83%） | 28/3000（0.93%） |
| 索引大小（同样是 1.35 MB 数据） | 784 KB | 517 KB |
| 冷查询（缓存为空）读取的索引字节数 / 索引范围数 | 784 KB / 12 | 517 KB / 8 |

`8.83%` 的行组检查比例接近上面的公式对 10 个过滤器算出的 `9.6%`，`0.93%` 则接近单个过滤器对应的 `r = 0.01`；这些百分比来自一次合成测试的观测样本，并非保证。

这里的“冷查询”指进程启动后的第一次查询，此时缓存为空，所有索引字节都需要从存储读取。表格最后一行统计的是读取索引内容所用的范围数，而不是过滤器的数量。

如果查询的词项预计能在数据中找到，默认值更合适，它能减少稀疏词项的候选行：在没有其他过滤器误判时约为 `10240` 行，即一个过滤器的范围。误判会增加候选的过滤器和候选行，词项出现在一个行组的所有过滤器中时可能需要读取整个行组。如果大部分查询只关心某个词项在大行组中是否出现，可以适当增大 `granularity`：索引更小，并且几乎能跳过所有行组。当 `granularity` 与行组大小相同（如上面的对齐示例）时，每个被保留的行组都要读取整个行组；其他取值只会保留包含该词项或出现误判的过滤器。

实际效果取决于 `false_positive_rate` 以及一个行组包含多少个过滤器。粒度越细，索引也越大，每次查询读取的索引字节数越多，如表格最后两行所示。

建议把 `granularity` 控制在 `max_row_group_row_count`（默认 `102400`）以内。每个过滤器按文件中的行顺序划分，不按行组边界划分，因此 `granularity` 大于行组大小时，一个过滤器会跨多个行组；只要词项出现在该过滤器中，它覆盖的这些行组都无法被跳过。

#### 后端选择

GreptimeDB 提供两种全文索引后端用于高效日志搜索：

:::note
以下索引大小来自 Greptime 的实测，实际大小取决于数据内容和索引配置。
:::

1. **Bloom 后端**
   - 最适合：通用日志搜索
   - 特点：
     - 使用 Bloom 过滤器进行高效过滤
     - 存储开销较低
     - 在不同查询模式下性能稳定
   - 限制：
     - 对于高选择性查询稍慢
   - 存储成本示例：
     - 原始数据：约 10GB
     - Bloom 索引：约 1GB

2. **Inverted 后端**
   - 最适合：高选择性查询（如 TraceID 等唯一值），以及统计或读取包含特定词项的行
   - 特点：
     - 记录每个词项所在的行，可以按行跳过数据
     - 对支持的条件，只用索引计数或定位匹配行。参见[倒排后端的精确判定](#倒排后端的精确判定)。
   - 限制：
     - 存储开销高于 Bloom 后端

两种后端都可以加速 `matches_term`、`matches()`，以及能提取出索引词项的 `LIKE` 和正则条件。索引跳过不可能匹配的数据，剩余行仍按原始条件过滤；[倒排后端的精确判定](#倒排后端的精确判定)中所列的查询除外。

#### 倒排后端的精确判定

在 append 模式的表上，如果列使用不区分大小写的 `inverted` 索引，以下条件只用索引即可判定：

- `matches_term(lower(column), 'term')`，其中 `term` 是一个由小写 ASCII 字母和数字组成的词（如 `'error'`），或两个 CJK 字符（如 `'手机'`）。
- 设置 `positions = 'true'` 后的短语：首尾都是字母或数字的小写 ASCII 短语（如 `'connection refused'`），以及首尾各有两个 CJK 字符的短语（如 `'连接失败'`）。
- 同一列上这类条件的 `AND` 组合。每个条件可以是单个词或短语、它们的 `OR`，或者对前两者取 `NOT`，且至少有一个条件不是 `NOT`。

对这些条件：

- 时间范围完整覆盖的 SST 文件，`COUNT(*)` 直接由索引计算，不读取文件数据。被时间范围截断的文件，或者其他列也有条件时，只读取匹配的行。
- 不带 `ORDER BY`（带不带 `LIMIT`、`OFFSET` 均可）、且除这些条件外不读取该索引列的查询（例如直接选取其他列，或对其他列做聚合），只读取匹配的行，并跳过该索引列。其他列上的条件在这些行上计算。
- 按时间索引 `ORDER BY` 并带 `LIMIT n` 的查询，先读取匹配行的时间索引，只为可能进入结果的行读取其他列。

这些优化需要开启 `region_engine.mito.experimental_metadata_aggr`（默认开启）。memtable 中的数据和没有可用索引的 SST 文件仍按原始条件扫描过滤。`EXPLAIN ANALYZE VERBOSE` 中，`files_proven` 和 `rows_proven` 表示由索引判定的文件数和行数，`files_undecided` 表示其余文件数。

#### 性能对比

索引效果取决于查询条件和词项在数据块中的分布。对于无法提取索引词项的条件，全文索引不进行剪枝。使用 `EXPLAIN ANALYZE VERBOSE` 检查索引剪枝效果。`rg_fulltext_filtered` 和 `rows_fulltext_filtered` 分别表示全文索引跳过的行组数和行数。如果所有索引块中都有可能匹配的数据，即使使用了索引，也可能没有跳过任何行。

#### LIKE 查询

全文索引支持区分大小写的 `LIKE` 条件，要求使用默认反斜杠转义符（`\`）。匹配模式必须保证所有匹配结果都包含完整词项或相邻的两个 CJK 字符（bigram）。例如：

```sql
SELECT * FROM logs WHERE message LIKE '%disk quota exceeded%';
SELECT * FROM logs WHERE message LIKE '%手机%';
SELECT * FROM logs WHERE lower(message) LIKE '%disk quota exceeded%';
```

第一个模式包含中间完整词项 `quota`；第二个包含 CJK bigram `手机`。第三种模式要求索引设置 `case_sensitive=false`。
`LIKE '%error%'` 的两端没有词边界保证，因此不使用全文索引剪枝。`ILIKE` 和 `NOT LIKE` 也不使用该索引。
这些限制只影响索引使用，不改变查询结果。

#### 升级后重建 Bloom 全文索引

升级后，旧 SST 文件仍可查询，但旧格式的 Bloom 全文索引不再用于加速查询。需要等待 compaction 重写文件，或手动重建索引：

```sql
ADMIN BUILD_INDEX('logs');
```

该命令也支持重建旧版本的 Bloom 全文索引。完整用法参见 [构建索引](/reference/sql/admin.md#构建索引)。

#### 配置示例

**创建带全文索引的表**

```sql only=http,mysql
-- 使用 Bloom 后端（大多数情况推荐）
CREATE TABLE logs (
    `timestamp` TIMESTAMP(9) TIME INDEX,
    `message` STRING FULLTEXT INDEX WITH (
        backend = 'bloom',
        analyzer = 'English',
        case_sensitive = 'false'
    )
);
```

```sql no-run
-- 使用 Inverted 后端，用于高选择性查询
CREATE TABLE logs (
    `timestamp` TIMESTAMP(9) TIME INDEX,
    `message` STRING FULLTEXT INDEX WITH (
        backend = 'inverted',
        analyzer = 'English',
        case_sensitive = 'false'
    )
);
```

**修改现有表**

```sql
-- 在现有列上启用全文索引
ALTER TABLE monitor 
MODIFY COLUMN load_15 
SET FULLTEXT INDEX WITH (
    analyzer = 'English',
    case_sensitive = 'false',
    backend = 'bloom'
);
```

```sql no-run
-- 更改全文索引配置
ALTER TABLE logs
MODIFY COLUMN message
SET FULLTEXT INDEX WITH (
    analyzer = 'English',
    case_sensitive = 'false',
    backend = 'inverted'
);
```

## 修改索引

使用 `ALTER TABLE` 添加、修改或删除列的索引，参见 [ALTER TABLE](/reference/sql/alter.md#alter-table)。要为已有数据构建新添加的索引，执行 `ADMIN build_index('<table_name>')`。

## 最佳实践

1. 先不添加额外的索引，常用的过滤条件不够快时再添加。
2. 为经常出现在 `WHERE` 中、且不在主键最前面的列建索引。
3. 用 `EXPLAIN ANALYZE VERBOSE` 执行查询，检查索引跳过了多少数据。

## 性能考虑

索引需要额外的存储空间，会增加 flush 和 compaction 的工作量，索引缓存也占用内存。查询用不到的索引可以删除。
