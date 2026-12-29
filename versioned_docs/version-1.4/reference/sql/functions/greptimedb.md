---
keywords: [GreptimeDB functions, string functions, math functions, date and time functions, admin functions]
description: GreptimeDB-specific SQL functions and extensions beyond DataFusion.
---

import TOCInline from '@theme/TOCInline';

# GreptimeDB Functions

<TOCInline toc={toc} />

## String Functions

DataFusion [String Function](./df-functions.md#string-functions).

GreptimeDB provides:
* `matches_term(expression, term)` for full text search. For details, read the [Fulltext Search](/user-guide/logs/fulltext-search.md).
* `regexp_extract(str, regexp)` to extract the first substring in a string that matches a regular expression. Returns `NULL` if no match is found.

**MySQL-Compatible String Functions:**

GreptimeDB also provides the following MySQL-compatible string functions:
* `locate(substr, str[, pos])` - Returns the position of the first occurrence of substring
* `elt(N, str1, str2, ...)` - Returns the Nth string from the list
* `field(str, str1, str2, ...)` - Returns the index of the first string that matches
* `insert(str, pos, len, newstr)` - Inserts a substring at a specified position
* `space(N)` - Returns a string of N space characters
* `format(X, D)` - Formats a number with thousand separators and D decimal places
* `ucase(str)`, `lcase(str)`, and `mid(str, pos, len)` - Aliases of [`upper`](./df-functions.md#upper), [`lower`](./df-functions.md#lower), and [`substr`](./df-functions.md#substr)

### regexp_extract

Extracts the first substring in a string that matches a [regular expression](https://docs.rs/regex/latest/regex/#syntax). Returns `NULL` if no match is found.

```sql no-run
regexp_extract(str, regexp)
```

**Arguments:**

- **str**: String expression to operate on. Can be a constant, column, or function, and any combination of operators.
- **regexp**: Regular expression to match against. Can be a constant, column, or function.

**Note on Escaping:**

GreptimeDB's regex escape behavior differs between MySQL and PostgreSQL compatibility modes:
- **MySQL mode**: Requires double backslashes for escape sequences (e.g., `\\d`, `\\s`)
- **PostgreSQL mode**: Single backslashes work by default (e.g., `\d`, `\s`), or use `E''` prefix for consistency with MySQL (e.g., `E'\\d'`)

**Examples:**

```sql
SELECT regexp_extract('version 1.2.3', '\d+\.\d+\.\d+');
-- Returns: 1.2.3

SELECT regexp_extract('Phone: 123-456-7890', '\d{3}-\d{3}-\d{4}');
-- Returns: 123-456-7890

SELECT regexp_extract('no match here', '\d+\.\d+\.\d+');
-- Returns: NULL
```

### locate

Returns the position of the first occurrence of substring `substr` in string `str`. Optionally, you can specify a starting position `pos`. Returns 0 if the substring is not found.

```sql no-run
locate(substr, str[, pos])
```

**Arguments:**

- **substr**: The substring to search for.
- **str**: The string to search in.
- **pos** (optional): The position to start searching from (1-based). If omitted, searching starts from the beginning.

**Examples:**

```sql
SELECT locate('world', 'hello world');
-- Returns: 7

SELECT locate('o', 'hello world', 6);
-- Returns: 8 (finds the second 'o')

SELECT locate('xyz', 'hello world');
-- Returns: 0 (not found)
```

### elt

Returns the Nth string from a list of strings. Returns `NULL` if N is less than 1, greater than the number of strings, or `NULL`.

```sql no-run
elt(N, str1, str2, str3, ...)
```

**Arguments:**

- **N**: The index of the string to return (1-based).
- **str1, str2, str3, ...**: The list of strings.

**Examples:**

```sql
SELECT elt(2, 'apple', 'banana', 'cherry');
-- Returns: banana

SELECT elt(0, 'apple', 'banana', 'cherry');
-- Returns: NULL
```

### field

Returns the index (1-based) of the first string that matches `str` in the list. Returns 0 if no match is found or if `str` is `NULL`.

```sql no-run
field(str, str1, str2, str3, ...)
```

**Arguments:**

- **str**: The string to search for.
- **str1, str2, str3, ...**: The list of strings to search in.

**Examples:**

```sql
SELECT field('banana', 'apple', 'banana', 'cherry');
-- Returns: 2

SELECT field('grape', 'apple', 'banana', 'cherry');
-- Returns: 0 (not found)
```

### insert

Inserts a substring into a string at a specified position, replacing a specified number of characters.

```sql no-run
insert(str, pos, len, newstr)
```

**Arguments:**

- **str**: The original string.
- **pos**: The position to start inserting (1-based).
- **len**: The number of characters to replace.
- **newstr**: The string to insert.

**Examples:**

```sql
SELECT insert('Quadratic', 3, 4, 'What');
-- Returns: QuWhattic

SELECT insert('Quadratic', 3, 100, 'What');
-- Returns: QuWhat (replaces to end of string)
```

### space

Returns a string consisting of N space characters.

```sql no-run
space(N)
```

**Arguments:**

- **N**: The number of spaces to return. Returns empty string if N is negative.

**Examples:**

```sql
SELECT space(5);
-- Returns: '     ' (5 spaces)

SELECT concat('hello', space(3), 'world');
-- Returns: 'hello   world'
```

### format

Formats a number with thousand separators and a specified number of decimal places.

```sql no-run
format(X, D)
```

**Arguments:**

- **X**: The number to format.
- **D**: The number of decimal places (0-30).

**Examples:**

```sql
SELECT format(1234567.891, 2);
-- Returns: 1,234,567.89

SELECT format(1234567.891, 0);
-- Returns: 1,234,568
```

## Math Functions

DataFusion [Math Function](./df-functions.md#math-functions).

GreptimeDB provides:

### clamp

* `clamp(value, lower, upper)` to restrict a given value between a lower and upper bound:

```sql
SELECT CLAMP(10, 0, 1);
```

```text
+------------------------------------+
| clamp(Int64(10),Int64(0),Int64(1)) |
+------------------------------------+
|                                  1 |
+------------------------------------+
```

```sql
SELECT CLAMP(0.5, 0, 1)
```

```text
+---------------------------------------+
| clamp(Float64(0.5),Int64(0),Int64(1)) |
+---------------------------------------+
|                                   0.5 |
+---------------------------------------+
```

### clamp_min

* `clamp_min(value, lower)` to raise values below the lower bound to the bound:

```sql
SELECT clamp_min(5, 10);
```

```text
+-------------------------------+
| clamp_min(Int64(5),Int64(10)) |
+-------------------------------+
|                            10 |
+-------------------------------+
```

### clamp_max

* `clamp_max(value, upper)` to reduce values above the upper bound to the bound:

```sql
SELECT clamp_max(5, 1);
```

```text
+------------------------------+
| clamp_max(Int64(5),Int64(1)) |
+------------------------------+
|                            1 |
+------------------------------+
```

### mod

* `mod(x, y)` to get the remainder of a number divided by another number:
```sql
SELECT mod(18, 4);
```

```text
+-------------------------+
| mod(Int64(18),Int64(4)) |
+-------------------------+
|                       2 |
+-------------------------+
```

### MySQL aliases

| Alias | Function |
| --- | --- |
| `ceiling(x)` | [`ceil`](./df-functions.md#ceil) |
| `rand()` | [`random`](./df-functions.md#random) |
| `std(x)` | [`stddev_pop`](./df-functions.md#stddev_pop) |
| `variance(x)` | [`var_pop`](./df-functions.md#var_pop) |

## Date and Time Functions

DataFusion [Time and Date Function](./df-functions.md#time-and-date-functions).
GreptimeDB provides:

* [date_add](#date_add)
* [date_sub](#date_sub)
* [date_format](#date_format)
* [to_unixtime](#to_unixtime)
* [timezone](#timezone)

### date_add

*  `date_add(expression, interval)` to add an interval value to Timestamp, Date, or DateTime

```sql
SELECT date_add('2023-12-06'::DATE, '3 month 5 day');
```

```
+----------------------------------------------------+
| date_add(Utf8("2023-12-06"),Utf8("3 month 5 day")) |
+----------------------------------------------------+
| 2024-03-11                                         |
+----------------------------------------------------+
```

### date_sub

* `date_sub(expression, interval)` to subtract an interval value to Timestamp, Date, or DateTime

```sql
SELECT date_sub('2023-12-06 07:39:46.222'::TIMESTAMP_MS, '5 day'::INTERVAL);
```

```
+-----------------------------------------------------------------------------------------------------------------------------------------+
| date_sub(arrow_cast(Utf8("2023-12-06 07:39:46.222"),Utf8("Timestamp(Millisecond, None)")),IntervalMonthDayNano("92233720368547758080")) |
+-----------------------------------------------------------------------------------------------------------------------------------------+
| 2023-12-01 07:39:46.222000                                                                                                              |
+-----------------------------------------------------------------------------------------------------------------------------------------+
```

### date_format

* `date_format(expression, fmt)` to format Timestamp, Date, or DateTime into string by the format:

Supports `Date32`, `Date64`, and all `Timestamp` types.

```sql
SELECT date_format('2023-12-06 07:39:46.222'::TIMESTAMP, '%Y-%m-%d %H:%M:%S:%3f');
```

```
+-----------------------------------------------------------------------------------------------------------------------------+
| date_format(arrow_cast(Utf8("2023-12-06 07:39:46.222"),Utf8("Timestamp(Millisecond, None)")),Utf8("%Y-%m-%d %H:%M:%S:%3f")) |
+-----------------------------------------------------------------------------------------------------------------------------+
| 2023-12-06 07:39:46:222                                                                                                     |
+-----------------------------------------------------------------------------------------------------------------------------+
```

Supported specifiers refer to the [chrono::format::strftime](https://docs.rs/chrono/latest/chrono/format/strftime/index.html) module.

### to_unixtime

* `to_unixtime(expression)` to convert the expression into the Unix timestamp in seconds. The argument can be integers (Unix timestamp in milliseconds), Timestamp, Date, DateTime, or String. If the argument is the string type, the function will first try to convert it into a DateTime, Timestamp, or Date.

```sql
select to_unixtime('2023-03-01T06:35:02Z');
```

```
+-------------------------------------------+
| to_unixtime(Utf8("2023-03-01T06:35:02Z")) |
+-------------------------------------------+
|                                1677652502 |
+-------------------------------------------+
```

```sql
select to_unixtime('2023-03-01'::date);
```

```
+---------------------------------+
| to_unixtime(Utf8("2023-03-01")) |
+---------------------------------+
|                      1677628800 |
+---------------------------------+
```

### timezone

* `timezone()` to retrieve the current session timezone:

```sql
select timezone();
```

```
+------------+
| timezone() |
+------------+
| UTC        |
+------------+
```

## System Functions

* `isnull(expression)` to check whether an expression is `NULL`:
```sql
 SELECT isnull(1);
```

```text
 +------------------+
| isnull(Int64(1)) |
+------------------+
|                0 |
+------------------+
```

```sql
SELECT isnull(NULL);
```

```text
+--------------+
| isnull(NULL) |
+--------------+
|            1 |
+--------------+
```


* `build()` retrieves the GreptimeDB build info.
* `version()` retrieves the GreptimeDB version.
* `database()` retrieves the current session database:

```sql
select database();
```

```text
+------------+
| database() |
+------------+
| public     |
+------------+
```

* `schema()` and `current_schema()` retrieve the current session database, like `database()`.
* `user()`, `current_user()`, and `session_user()` retrieve the user name of the current session.
* `connection_id()` retrieves the ID of the current connection. `pg_backend_pid()` is the PostgreSQL equivalent. Use the ID with [`KILL QUERY`](../session.md#kill) on the same Frontend. IDs are not unique across Frontends.
* `read_preference()` retrieves the [read preference](/enterprise/read-replicas/query-read-replicas.md) of the current session.

## Mergeable aggregate states

These functions store aggregate states as `BINARY`, merge multiple states, and calculate a result. Average states and population-standard-deviation states are not interchangeable.

| Function | Input | Return type | Behavior |
| --- | --- | --- | --- |
| `avg_state(value)` | `DOUBLE` | `BINARY` | Aggregate the count and sum of non-NULL values. |
| `avg_merge(state)` | `BINARY` | `BINARY` | Merge average states. |
| `avg_calc(state)` | `BINARY` | `DOUBLE` | Calculate the average from a state. |
| `stddev_pop_state(value)` | `DOUBLE` | `BINARY` | Aggregate population-standard-deviation state using Welford's algorithm. |
| `stddev_pop_merge(state)` | `BINARY` | `BINARY` | Merge population-standard-deviation states. |
| `stddev_pop_calc(state)` | `BINARY` | `DOUBLE` | Calculate the population standard deviation from a state. |

`*_state` and `*_merge` are aggregate functions and ignore NULL inputs. `*_calc` functions are scalar functions. Empty input produces an empty state; calculating an empty or NULL state returns NULL. A population with one non-NULL value has a standard deviation of `0`.

`avg_merge`, `avg_calc`, and `stddev_pop_merge` return an error for invalid states. `stddev_pop_calc` returns NULL for an invalid state. Population-standard-deviation state functions reject non-finite values and arithmetic that produces non-finite intermediate results.

This query creates states per group, then merges them into overall statistics:

```sql
WITH samples AS (
    SELECT * FROM (VALUES
        ('a', 1.0::DOUBLE), ('a', 2.0::DOUBLE),
        ('b', 3.0::DOUBLE), ('b', 4.0::DOUBLE)
    ) AS t(group_id, value)
), states AS (
    SELECT group_id,
           avg_state(value) AS mean_state,
           stddev_pop_state(value) AS deviation_state
    FROM samples
    GROUP BY group_id
)
SELECT avg_calc(avg_merge(mean_state)) AS mean,
       round(stddev_pop_calc(stddev_pop_merge(deviation_state)), 6) AS deviation
FROM states;
```

The result is `mean = 2.5` and `deviation = 1.118034`. Intermediate states can be stored in `BINARY` columns for later rollups.

## Admin Functions

GreptimeDB provides `ADMIN` statement to run the administration functions, please refer to [ADMIN](/reference/sql/admin.md) reference.
