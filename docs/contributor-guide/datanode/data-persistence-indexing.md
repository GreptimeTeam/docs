---
keywords: [data persistence, indexing, SST file format, Apache Parquet, inverted index, OpenDAL]
description: Explanation of data persistence and indexing in GreptimeDB, including SST file format, indexing methods, and the use of OpenDAL.
---

# Data Persistence and Indexing

Like other LSM-tree storage engines, GreptimeDB persists data from memtables to durable storage such as a local filesystem or object storage. It uses [Apache Parquet][1] as the persistent file format.

## SST File Format

Parquet is an open source columnar format that provides fast data querying and has already been adopted by many projects, such as Delta Lake.

Parquet organizes data as row groups, column chunks, and pages. A row group contains one column chunk for each column, and each column chunk contains one or more pages. Pages are the units of encoding and compression; column chunks are the I/O units for reading selected columns.

First, clustering data by column makes file scanning more efficient, especially when only a few columns are queried, which is very common in analytical systems.

Second, values within a column tend to be similar, which improves compression with techniques such as dictionary encoding and run-length encoding (RLE).

The following diagram from the Apache Parquet specification also shows the physical file layout: column chunks are stored by row group, while file metadata and its length are written in the footer.

<img src="/parquet-file-layout.gif" alt="Apache Parquet file layout" width="601"/>

*Source: Apache Parquet [FileLayout.gif](https://github.com/apache/parquet-format/blob/master/doc/images/FileLayout.gif). Copyright 2014 The Apache Software Foundation, licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).*

## Data Persistence

The configuration item `region_engine.mito.global_write_buffer_size` sets the total memory that memtables can use before a flush is triggered. When the buffered data reaches this threshold, Mito selects memtables and flushes them to SST files.

## Indexing Data in SST Files

Parquet stores row-group column statistics such as minimum, maximum, and null count in each column chunk's metadata. Page metadata and optional column indexes can provide finer-grained statistics.

![A name predicate uses Parquet column statistics to skip one row group while retaining another as a read candidate.](/parquet-row-group-statistics.svg)

For example, a query filtering for `name` = `Emily` can skip row group 0 because the maximum `name` value is `Charlie`. This avoids reading that row group.

## Index Files

When an SST has one or more configured index outputs, GreptimeDB writes them to a Puffin file associated with that SST. An SST with no applicable index does not need a Puffin file.

[Puffin][3] provides a container for index blobs and their metadata, allowing different index structures to share one file.

![A Puffin file starts with magic bytes, followed by one blob per index, and ends with a footer that records the type and offset of each blob.](/puffin-file-layout.svg)

Mito can write three kinds of index for an SST. Each one narrows the rows to scan for the predicates that suit it:

| Index | Structure | Suitable predicates |
| --- | --- | --- |
| [Inverted](#inverted-index) | FST and bitmaps per column | Equality, ranges, `IN`, and regular expressions on columns with few distinct values |
| Skipping | Bloom filter per block of rows | Equality on columns with many distinct values, such as a trace ID |
| Full-text | Tokenized terms, with a Bloom filter or inverted index backend | Term searches in text columns |

See [Data Index](/user-guide/manage-data/data-index.md) for how to create and choose them.

## Inverted Index

An inverted index maps each value of a column to the data segments that contain it. A data segment is a fixed number of consecutive rows in an SST file. With the index, a scan skips the segments that cannot match the query.

![Three filters find the segment sets {0,1,2}, {1,2,3,5}, and {2} in the indexes of job, handler, and status. Only segment 2 is in all of them, so only segment 2 is scanned.](/inverted-index-search.svg)

The query in the figure looks for rows where `job` equals `apiserver`, `handler` matches `.*users`, and `status` matches `4..`. It intersects the segments found for each filter, scans the segments that remain, and applies the filters to their rows.

### Inverted Index Format

![An inverted-index blob contains one index per column followed by footer metadata; each column index contains a null bitmap, posting bitmaps, and an FST.](/inverted-index-blob-layout.svg)

GreptimeDB builds inverted indexes by column. Each column index contains a null bitmap, multiple posting bitmaps, and an FST. The blob footer records the offsets, sizes, and metadata needed to locate and decode the column indexes.

The FST (Finite State Transducer) maps column values to the positions of their bitmaps. It is compact and supports searches such as regular expression matching. In a bitmap, each bit represents one data segment.

### Index Data Segments

GreptimeDB divides an SST file into data segments with an equal number of rows. A scan reads only the segments that match the query conditions.

For example, if a data segment contains 1024 rows and the list of data segments identified through the inverted index for the query conditions is `[0, 2]`, then only the 0th and 2nd data segments in the SST file—from rows 0 to 1023 and 2048 to 3071, respectively—need to be scanned.

The number of rows in a data segment is controlled by the engine option `index.inverted_index.segment_row_count`, which defaults to `1024`. A smaller value means more precise indexing and often results in better query performance but increases the cost of index storage. By adjusting this option, a balance can be struck between storage costs and query performance.

## Unified Data Access Layer: OpenDAL

GreptimeDB uses [OpenDAL][2] to provide a common access layer for local filesystems and object stores. Changing the configured storage backend does not migrate existing data.

[1]: https://parquet.apache.org
[2]: https://github.com/apache/opendal
[3]: https://iceberg.apache.org/puffin-spec
