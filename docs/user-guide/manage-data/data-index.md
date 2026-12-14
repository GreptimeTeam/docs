---
keywords: [index, inverted index, skipping index, full-text index, query performance]
description: Learn about different types of indexes in GreptimeDB, including inverted index, skipping index, and full-text index, and how to use them effectively to optimize query performance.
---

# Data Index

GreptimeDB provides various indexing mechanisms to accelerate query performance. Indexes are essential database structures that help optimize data retrieval operations by creating efficient lookup paths to specific data.

## Overview

Indexes in GreptimeDB are specified during table creation and are designed to improve query performance for different types of data and query patterns. The database currently supports these types of indexes:

- Inverted Index
- Skipping Index
- Fulltext Index

Notice that in this chapter we are narrowing the word "index" to those related to data value indexing. PRIMARY KEY and TIME INDEX can also be treated as index in some scenarios, but they are not covered here.

## Index Types

### Inverted Index

An inverted index is particularly useful for tag columns. It creates a mapping between unique tag values and their corresponding rows, enabling fast lookups for specific tag values.

The inverted index is not automatically applied to tag columns.
You need to manually create an inverted index by considering the following typical use cases:
- Querying data by tag values
- Filtering operations on string columns
- Point queries on tag columns

Example:
```sql
CREATE TABLE monitoring_data (
    host STRING INVERTED INDEX,
    `region` STRING PRIMARY KEY INVERTED INDEX,
    cpu_usage DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

However, when a column has very high cardinality, the inverted index may not be the best choice due to the overhead of maintaining the index. It may bring high memory consumption and large index size. In this case, you may consider using the skipping index.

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

Skipping index suits for columnar data systems like GreptimeDB. It maintains metadata about value ranges within data blocks, allowing the query engine to skip irrelevant data blocks during range queries efficiently. This index also has smaller size compare to others.

**Use Cases:**
- When certain values are sparse, such as MAC address codes in logs.
- Querying specific values that occur infrequently within large datasets

Example:
```sql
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

```sql
CREATE TABLE sensor_data (
    `domain` STRING PRIMARY KEY,
    device_id STRING SKIPPING INDEX WITH(type='BLOOM', granularity=1024, false_positive_rate=0.01),
    temperature DOUBLE,
    `timestamp` TIMESTAMP TIME INDEX,
);
```

Skipping index can't handle complex filter conditions, and usually has a lower filtering performance compared to inverted index or full-text index.

JSON2 supports Bloom filter skipping indexes on subpaths with explicit type
hints. Add `SKIPPING INDEX` after the path's type, optionally followed by
`WITH (granularity = '8192', false_positive_rate = '0.01')`. These indexes
accelerate equality and `IN` predicates, rather than range comparisons. See
[Skipping indexes on subpaths](/user-guide/logs/json2.md#skipping-indexes-on-subpaths)
for examples.

### Full-Text Index

Full-text index is designed for text search operations on string columns. It enables efficient searching of text content using word-based matching and text search capabilities. You can query text data with flexible keywords, phrases, or pattern matching queries.

**Use Cases:**
- Text search operations
- Pattern matching queries
- Large text filtering

Example:
```sql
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

- `granularity`: (For `bloom` backend) The number of rows covered by each Bloom filter. A smaller granularity typically means fewer candidate rows for a sparse present term when no other false positive occurs, but makes the index larger and makes a false positive more likely to keep a row group; a larger granularity keeps the index small and prunes absent terms more reliably, and at the size of a row group it trades a whole row group of candidate rows for each group that survives. See [Choosing a granularity](#choosing-a-granularity).
  - Supported values: positive integer
  - Default: `10240`

- `false_positive_rate`: (For `bloom` backend) The probability of misidentifying a block. A lower rate improves accuracy (better filtering) but increases index size.
  - Supported values: float between `0` and `1`
  - Default: `0.01`

#### Choosing a granularity

The `bloom` backend writes one Bloom filter for every `granularity` rows,
`10240` by default, and adds every token in those rows to that filter. Nothing
is sampled. A row group is pruned only when every filter that overlaps it
reports the term absent. How many filters overlap a row group is the number that
actually falls in its rows, which depends on the file-relative offsets of the
filters. With the default `max_row_group_row_count` of `102400` rows and aligned
filters, a row group holds `10` filters at the default granularity.

A present term and an absent term behave differently:

- **Present term.** The filter that holds the term reports it present, so the
  row group is kept. If the term occurs in one filter and no other filter
  reports a false positive, the candidate rows are about one granularity, the
  range that filter covers: `10240` at the default. An additional filter that
  also holds the term, or a false positive, adds its candidate rows too. A term
  that occurs in every filter overlapping the group can leave the whole row
  group as candidates, so reading a whole row group is not automatic for every
  larger granularity. Rows decoded from the candidate ranges can still include
  rows that do not match the term.
- **Absent term.** Each of the `n` filters in a row group can report a false
  positive on its own, with probability `r`, the configured
  `false_positive_rate`, so the group is kept with probability about
  `1 - (1 - r)^n`. At the defaults, `r = 0.01` and `n = 10` give about 9.6% per
  row group.

The following synthetic measurement indexes one SST of 307200 rows, which forms
3 row groups of the default `max_row_group_row_count`, and sets
`false_positive_rate = 0.01`. For the present-term case the queried term occurs
in exactly one filter. For the absent-term case, 1000 terms generated with seed
3093 all occur nowhere in the SST, so 1000 queries over 3 row groups give 3000
row-group checks:

| | `granularity = 10240` (default) | `granularity = 102400` |
| --- | --- | --- |
| Rows read, present term in one filter of the surviving row group | 10240 | 102400 |
| Absent terms: queries that could not prune all 3 row groups | 211/1000 (21.1%) | 26/1000 (2.6%) |
| Absent terms: row-group checks kept by a false positive | 265/3000 (8.83%) | 28/3000 (0.93%) |
| Index size, same 1.35 MB of data | 784 KB | 517 KB |
| Cold query, empty cache: index bytes read / index ranges read | 784 KB / 12 | 517 KB / 8 |

The `8.83%` check rate is close to the `9.6%` the formula predicts for 10
filters, while `0.93%` is close to `r = 0.01` for a single filter; these are
observed rates from one synthetic sample, not a guarantee.

The present-term, index size, and cold-query rows come from the initial run on
the same data and index geometry, not from this 1000-term sweep. "Cold" here
means the first query after the process starts, with an empty cache, so every
index byte is fetched from storage. The last row counts the ranges used to read
the index content, not the number of filters.

Queries for terms expected to be present benefit from the default, which
reduces the candidate rows of a sparse term: `10240` rows, one filter's worth,
when no other filter reports a false positive. False positives add more
candidate filters and rows, and a term that occurs in every filter of a group
can leave the whole group to read. Workloads dominated by "does this term
appear at all" over large row groups may prefer a larger granularity, which
keeps the index small and prunes almost every row group. When a granularity
matches the row-group size, as in the aligned example above, each surviving
group costs the whole group; other granularities retain only the filters that
hold the term or report a false positive.

The rates depend on `false_positive_rate` and on how many filters a row group
holds. Finer granularity also means a larger index and more index bytes read per
query, as the last two rows show.

Keep `granularity` at or below `max_row_group_row_count`, `102400` by default.
Filters follow the file's row order, not row-group boundaries, so with a larger
granularity one filter spans several row groups, and a term found anywhere in
that filter prevents pruning all of them.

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

```sql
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

You can always change the index type of columns by the `ALTER TABLE` statement, read the [reference](/reference/sql/alter.md#alter-table) for more info.

## Best Practices

1. Choose the appropriate index type based on your data type and query patterns
2. Index only the columns that are frequently used in WHERE clauses
3. Consider the trade-off between query performance, ingest performance and resource consumption
4. Monitor index usage and performance to optimize your indexing strategy continuously

## Performance Considerations

While indexes can significantly improve query performance, they come with some overhead:

- Additional storage space required for index structures
- Impact on flush and compaction performance due to index maintenance
- Memory usage for index caching

Choose indexes carefully based on your specific use case and performance requirements.
