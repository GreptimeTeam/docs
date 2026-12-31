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
hints. Both backends and the options below apply to these paths. See
[Full-text indexes on subpaths](/user-guide/logs/json2.md#full-text-indexes-on-subpaths).

When creating or modifying a full-text index, you can specify the following options using `FULLTEXT INDEX WITH`:

- `analyzer`: Sets the language analyzer for the full-text index
  - Supported values: `English`, `Chinese`
  - Default: `English`
  - Both settings use word boundaries aligned with `matches_term` and split runs of CJK characters (Han, Hiragana, Katakana, Hangul, and Bopomofo) into adjacent pairs (bigrams); a single CJK character is indexed as itself. Chinese, Japanese, and Korean text do not require a different analyzer.

- `case_sensitive`: Determines whether the full-text index is case-sensitive
  - Supported values: `true`, `false`
  - Default: `false`
  - This setting does not change the matching semantics of `matches_term` or `LIKE`. `matches_term(lower(column), ...)` and `lower(column) LIKE ...` can use the full-text index only when `case_sensitive=false`.

- `backend`: Sets the backend for the full-text index
  - Supported values: `bloom`, `inverted`. `tantivy` is accepted as another name for `inverted`, and `SHOW CREATE TABLE` displays `tantivy`.
  - Default: `bloom`

- `positions`: (For `inverted` backend) Whether the index records the position of each term in a row, so that phrases are answered from the index. See [Exact predicates on the inverted backend](#exact-predicates-on-the-inverted-backend).
  - Supported values: `true`, `false`
  - Default: `false`
  - Requires `case_sensitive = 'false'`. Positions make the index larger and slower to build.
  - After `positions` is turned on for an existing column, `ADMIN BUILD_INDEX` rebuilds the indexes of SST files written without positions. Until then, phrase queries on those files evaluate the text.

- `granularity`: (For `bloom` backend) The number of rows covered by each Bloom filter. A smaller granularity typically means fewer candidate rows for a sparse present term when no other false positive occurs, but makes the index larger and makes a false positive more likely to keep a row group; a larger granularity keeps the index small and prunes absent terms more reliably, and at the size of a row group it trades a whole row group of candidate rows for each group that survives. See [Choosing a granularity](#choosing-a-granularity).
  - Supported values: positive integer
  - Default: `10240`

- `false_positive_rate`: (For `bloom` backend) The probability of misidentifying a block. A lower rate improves accuracy (better filtering) but increases index size.
  - Supported values: float between `0` and `1`
  - Default: `0.01`

#### Choosing a granularity

The `bloom` backend writes one Bloom filter for every `granularity` rows,
`10240` by default, and adds every token in those rows to that filter. A row
group is pruned only when every filter that overlaps it reports the term
absent. How many filters overlap a row group is the number that actually falls
in its rows, which depends on the file-relative offsets of the filters. With the
default `max_row_group_row_count` of `102400` rows and aligned filters, a row
group holds `10` filters at the default granularity.

A present term and an absent term behave differently:

- **Present term.** The filter that holds the term reports it present, so the
  row group is kept. If the term occurs in one filter and no other filter
  reports a false positive, the candidate rows are about one granularity, the
  range that filter covers: `10240` at the default. An additional filter that
  also holds the term, or a false positive, adds its candidate rows too. A term
  that occurs in every filter overlapping the group can leave the whole row
  group as candidates. Rows decoded from the candidate ranges can still include
  rows that do not match the term.
- **Absent term.** Each of the `n` filters in a row group can report a false
  positive on its own, with probability `r`, the configured
  `false_positive_rate`, so the group is kept with probability about
  `1 - (1 - r)^n`. At the defaults, `r = 0.01` and `n = 10` give about 9.6% per
  row group.

The following synthetic measurement indexes one SST of 307200 rows, which forms
3 row groups of the default `max_row_group_row_count`, and sets
`false_positive_rate = 0.01`. For the present-term case the queried term occurs
in exactly one filter. For the absent-term case, 1000 terms all occur nowhere in
the SST, so 1000 queries over 3 row groups give 3000 row-group checks:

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

"Cold" here means the first query after the process starts, with an empty
cache, so every index byte is fetched from storage. The last row counts the
ranges used to read the index content, not the number of filters.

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

2. **Inverted Backend**
   - Best for: High-selectivity queries (e.g., unique values like TraceID), and counting or fetching the rows that contain specific terms
   - Features:
     - Records the rows that contain each term, so it can skip individual rows
     - Counts or locates the rows of supported predicates from the index alone. See [Exact predicates on the inverted backend](#exact-predicates-on-the-inverted-backend).
   - Limitations:
     - Higher storage overhead than the Bloom backend

Both backends serve `matches_term`, `matches()`, and the `LIKE` and regular expression predicates from which index terms can be extracted. The index skips data that cannot match, and the remaining rows are evaluated against the original predicate, except in the queries described in [Exact predicates on the inverted backend](#exact-predicates-on-the-inverted-backend).

#### Exact predicates on the inverted backend

On an append-mode table with a case-insensitive `inverted` index, the index alone decides these predicates:

- `matches_term(lower(column), 'term')`, where `term` is one lowercase word of ASCII letters and digits, such as `'error'`, or two CJK characters, such as `'手机'`.
- With `positions = 'true'`, phrases: lowercase ASCII phrases that start and end with a letter or digit, such as `'connection refused'`, and phrases that start and end with two CJK characters, such as `'连接失败'`.
- An `AND` of such conditions on one column, where each condition is a term or phrase, an `OR` of them, or a `NOT` of either, and at least one condition is not negated.

For these predicates:

- `COUNT(*)` over an SST file that the time range covers entirely is computed from the index without reading the file's data. For a file that the time range cuts, or when other columns have conditions, the count reads only the matching rows.
- A query without `ORDER BY`, with or without `LIMIT` and `OFFSET`, that does not read the indexed column outside these predicates, such as one that selects other columns as they are or aggregates them, reads only the matching rows and skips the indexed column. Conditions on other columns are evaluated on those rows.
- `ORDER BY` the time index with `LIMIT n` reads the time index of the matching rows first and fetches other columns only for rows that can be in the result.

These optimizations require `region_engine.mito.experimental_metadata_aggr`, which is enabled by default. Memtable data and SST files without a usable index are scanned and filtered by the original predicate. `EXPLAIN ANALYZE VERBOSE` reports the files and rows decided by the index as `files_proven` and `rows_proven`, and the other files as `files_undecided`.

#### Performance Comparison

Index effectiveness depends on the predicate and the distribution of terms across data blocks. Predicates without extractable index terms do not use full-text pruning. Use `EXPLAIN ANALYZE VERBOSE` to inspect index pruning. The `rg_fulltext_filtered` and `rows_fulltext_filtered` metrics report the row groups and rows skipped by the full-text index. A query can use the index without skipping any rows if all indexed blocks contain candidate matches.

#### LIKE queries

Full-text indexes support case-sensitive, non-negated `LIKE` predicates with the default backslash (`\`) escape character. The pattern must contain a complete term or CJK bigram that every matching value contains. For example:

```sql
SELECT * FROM logs WHERE message LIKE '%disk quota exceeded%';
SELECT * FROM logs WHERE message LIKE '%手机%';
SELECT * FROM logs WHERE lower(message) LIKE '%disk quota exceeded%';
```

The first pattern contains the complete middle term `quota`; the second contains the CJK bigram `手机`. The third pattern requires `case_sensitive=false` on the index.
`LIKE '%error%'` has no guaranteed word boundaries and does not use full-text pruning. `ILIKE` and `NOT LIKE` do not use the index either.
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
```

```sql no-run
-- Using the inverted backend for high-selectivity queries
CREATE TABLE logs (
    `timestamp` TIMESTAMP(9) TIME INDEX,
    `message` STRING FULLTEXT INDEX WITH (
        backend = 'inverted',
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
```

```sql no-run
-- Change full-text index configuration
ALTER TABLE logs
MODIFY COLUMN message
SET FULLTEXT INDEX WITH (
    analyzer = 'English',
    case_sensitive = 'false',
    backend = 'inverted'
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
