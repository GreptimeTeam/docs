---
keywords: [index, inverted index, skipping index, full-text index, query performance]
description: Learn about different types of indexes in GreptimeDB, including inverted index, skipping index, and full-text index, and how to use them effectively to optimize query performance.
---

# Data Index

An index lets a query skip data that cannot match its filter. This page describes the index types in GreptimeDB, the queries each one serves, and how to add them to a table.

## Overview

| Index | Suits | Conditions |
| --- | --- | --- |
| [Inverted index](#inverted-index) | Columns with low cardinality | `=`, `IN`, ranges, regular expressions |
| [Skipping index](#skipping-index) | Columns with high cardinality, such as `trace_id` | `=`, `IN` |
| [Full-text index](#full-text-index) | Text columns, such as log messages | Term and phrase search |

Indexes are optional. You can define them when you create a table or [add them later](#modify-indexes), on both Tag and Field columns. The primary key and the time index already set the order of the data; see [How GreptimeDB stores and reads data](/user-guide/deployments-administration/performance-tuning/design-table.md#how-greptimedb-stores-and-reads-data).

## Index Types

### Inverted Index

An inverted index maps each distinct value of a column to the rows that contain it. It suits columns with low cardinality that queries often filter on, such as a region, a status code, or a log level. Tag columns do not get an inverted index automatically; add one when queries filter on a Tag that is not at the front of the primary key.

Example:
```sql only=http,mysql
CREATE TABLE monitoring_data (
    host STRING INVERTED INDEX,
    `region` STRING PRIMARY KEY INVERTED INDEX,
    cpu_usage DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

For a column with high cardinality, use a [skipping index](#skipping-index), which takes less memory and storage.

JSON2 also supports inverted indexes on subpaths with explicit type hints.
Add `INVERTED INDEX` after the path's type:

```sql
CREATE TABLE indexed_logs (
    ts TIMESTAMP TIME INDEX,
    attrs JSON2 (
        service.name STRING INVERTED INDEX,
        http.status BIGINT INVERTED INDEX
    )
) WITH ('append_mode' = 'true');
```

### Skipping Index

A skipping index stores a Bloom filter for each block of rows. When a query filters the column with `=` or `IN`, the query engine skips the blocks that cannot contain the value. A skipping index is smaller than an inverted index and suits columns with high cardinality. For range comparisons such as `>` and `<`, use an inverted index.

**Use Cases:**
- When certain values are sparse, such as MAC address codes in logs.
- Querying specific values that occur infrequently within large datasets

Example:
```sql only=http,mysql
CREATE TABLE sensor_data (
    `domain` STRING PRIMARY KEY,
    device_id STRING SKIPPING INDEX,
    temperature DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

Skipping index supports options by `WITH`:
* `type`: The index type, only supports `BLOOM` type right now.
* `granularity`: (For `BLOOM` type) The size of data chunks covered by each filter. A smaller granularity improves filtering but increases index size. Default is `10240`.
* `false_positive_rate`: (For `BLOOM` type) The probability of misidentifying a block. A lower rate improves accuracy (better filtering) but increases index size. Value is a float between `0` and `1`. Default is `0.01`.

For example:

```sql only=http,mysql
CREATE TABLE sensor_data (
    `domain` STRING PRIMARY KEY,
    device_id STRING SKIPPING INDEX WITH(type='BLOOM', granularity=1024, false_positive_rate=0.01),
    temperature DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

A skipping index serves `=`, `IN`, and equality conditions joined by `OR`.

JSON2 supports Bloom filter skipping indexes on subpaths with explicit type
hints. Add `SKIPPING INDEX` after the path's type, optionally followed by
`WITH (granularity = '8192', false_positive_rate = '0.01')`. These indexes
accelerate equality and `IN` predicates, rather than range comparisons. See
[Skipping indexes on subpaths](/user-guide/logs/json2.md#skipping-indexes-on-subpaths)
for examples.

### Full-Text Index

A full-text index splits the text of a string column into terms, so that keyword, phrase, and pattern searches read only the data that can match.

**Use Cases:**
- Text search operations
- Pattern matching queries
- Large text filtering

Example:
```sql only=http,mysql
CREATE TABLE logs (
    `message` STRING FULLTEXT INDEX,
    `level` STRING PRIMARY KEY,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

#### Configuration Options

JSON2 also supports `FULLTEXT INDEX` on subpaths with explicit `STRING` type
hints. Both backends and the options below apply to these paths. Use
`matches_term` or eligible `LIKE` predicates with `bloom`, and `matches()` with
`tantivy`. See
[Full-text indexes on subpaths](/user-guide/logs/json2.md#full-text-indexes-on-subpaths).

When creating or modifying a full-text index, you can specify the following options using `FULLTEXT INDEX WITH`:

- `analyzer`: Sets the language analyzer for the full-text index
  - Supported values: `English`, `Chinese`
  - Default: `English`
  - On the `bloom` backend, both settings use word boundaries aligned with `matches_term` and adjacent Han-character pairs (bigrams). Chinese text does not require a different analyzer. The `tantivy` backend uses the selected language analyzer.

- `case_sensitive`: Determines whether the full-text index is case-sensitive
  - Supported values: `true`, `false`
  - Default: `false`
  - This setting does not change the matching semantics of `matches_term` or `LIKE`. `matches_term(lower(column), ...)` and `lower(column) LIKE ...` can use the Bloom full-text index only when `case_sensitive=false`.

- `backend`: Sets the backend for the full-text index
  - Supported values: `bloom`, `tantivy`
  - Default: `bloom`

- `granularity`: (For `bloom` backend) The size of data chunks covered by each filter. A smaller granularity improves filtering but increases index size.
  - Supported values: positive integer
  - Default: `10240`

- `false_positive_rate`: (For `bloom` backend) The probability of misidentifying a block. A lower rate improves accuracy (better filtering) but increases index size.
  - Supported values: float between `0` and `1`
  - Default: `0.01`

#### Backend Selection

GreptimeDB provides two full-text index backends for efficient log searching:

:::note
The index sizes below come from Greptime's testing. Actual sizes depend on the data and index configuration.
:::

1. **Bloom Backend**
   - Best for: General-purpose log searching
   - Features:
     - Uses Bloom filter for efficient filtering
     - Lower storage overhead
     - Consistent performance across different query patterns
   - Limitations:
     - Slightly slower for high-selectivity queries
   - Storage Cost Example:
     - Original data: ~10GB
     - Bloom index: ~1GB

2. **Tantivy Backend**
   - Best for: High-selectivity queries (e.g., unique values like TraceID)
   - Features:
     - Uses inverted index for fast exact matching
     - Excellent performance for high-selectivity queries
   - Limitations:
     - Higher storage overhead (close to original data size)
     - Slower performance for low-selectivity queries
   - Storage Cost Example:
     - Original data: ~10GB
     - Tantivy index: ~10GB

| Backend | Queries that use the index |
| --- | --- |
| `bloom` | `matches_term` and `LIKE` predicates with extractable index terms. The index skips blocks that cannot match; remaining rows are evaluated against the original predicate. |
| `tantivy` | `matches()` queries. `matches_term` does not use the Tantivy index and executes by scanning. |

#### Performance Comparison

Index effectiveness depends on the predicate and the distribution of terms across data blocks. Predicates without extractable index terms do not use Bloom full-text pruning. Use `EXPLAIN ANALYZE VERBOSE` to inspect index pruning. The `rg_fulltext_filtered` and `rows_fulltext_filtered` metrics report the row groups and rows skipped by the full-text index. A query can use the index without skipping any rows if all indexed blocks contain candidate matches.

#### LIKE queries

The Bloom full-text index supports case-sensitive, non-negated `LIKE` predicates with the default backslash (`\`) escape character. The pattern must contain a complete term or Han bigram that every matching value contains. For example:

```sql
SELECT * FROM logs WHERE message LIKE '%disk quota exceeded%';
SELECT * FROM logs WHERE message LIKE '%手机%';
SELECT * FROM logs WHERE lower(message) LIKE '%disk quota exceeded%';
```

The first pattern contains the complete middle term `quota`; the second contains the Han bigram `手机`. The third pattern requires `case_sensitive=false` on the index.
`LIKE '%error%'` has no guaranteed word boundaries and does not use Bloom full-text pruning. `ILIKE` and `NOT LIKE` do not use this index either.
These restrictions affect index use, not query results.

#### Rebuild Bloom full-text indexes after upgrading

Legacy Bloom full-text indexes are no longer used for pruning. Existing SST files remain readable, but queries scan them without Bloom full-text pruning until compaction rewrites the files or the indexes are rebuilt manually:

```sql
ADMIN BUILD_INDEX('logs');
```

This command also rebuilds Bloom full-text indexes with an outdated format version. See [Build Index](/reference/sql/admin.md#build-index) for details.

#### Examples

**Creating a Table with Full-Text Index**

```sql only=http,mysql
-- Using Bloom backend (recommended for most cases)
CREATE TABLE logs (
    `timestamp` TIMESTAMP(9) TIME INDEX,
    `message` STRING FULLTEXT INDEX WITH (
        backend = 'bloom',
        analyzer = 'English',
        case_sensitive = 'false'
    )
);

-- Using Tantivy backend for matches() queries
CREATE TABLE logs (
    `timestamp` TIMESTAMP(9) TIME INDEX,
    `message` STRING FULLTEXT INDEX WITH (
        backend = 'tantivy',
        analyzer = 'English',
        case_sensitive = 'false'
    )
);
```

**Modifying an Existing Table**

```sql
-- Enable full-text index on an existing column
ALTER TABLE monitor 
MODIFY COLUMN load_15 
SET FULLTEXT INDEX WITH (
    analyzer = 'English',
    case_sensitive = 'false',
    backend = 'bloom'
);

-- Change full-text index configuration
ALTER TABLE logs
MODIFY COLUMN message
SET FULLTEXT INDEX WITH (
    analyzer = 'English',
    case_sensitive = 'false',
    backend = 'tantivy'
);
```

Fulltext index usually comes with following drawbacks:

- Additional storage for index data
- Increased flush and compaction latency as each text document needs to be tokenized and indexed
- May not be optimal for simple prefix or suffix matching operations

## Modify indexes

Add, change, or remove the index of a column with `ALTER TABLE`; see the [reference](/reference/sql/alter.md#create-an-index-for-a-column). To build a new index for data that is already stored, run `ADMIN build_index('<table_name>')`.

## Best Practices

1. Start without extra indexes, and add one when a common filter is not fast enough.
2. Index columns that often appear in `WHERE` and are not at the front of the primary key.
3. Run the query with `EXPLAIN ANALYZE VERBOSE` to check how much data the index skips.

## Performance Considerations

Indexes take additional storage, add work to flush and compaction, and use memory for the index cache. Remove an index that your queries do not use.
