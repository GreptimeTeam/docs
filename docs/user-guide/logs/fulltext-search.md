---
keywords: [query logs, pattern matching, matches_term, query statements, log analysis]
description: Provides a guide on using GreptimeDB's query language for effective searching and analysis of log data, including pattern matching and query statements.
---

# Full-Text Search

This document provides a guide on how to use GreptimeDB's query language for effective searching and analysis of log data.

GreptimeDB allows for flexible querying of data using SQL statements. This section introduces specific search functions and query statements designed to enhance your log querying capabilities.

The examples query the `logs` table in the [sample data](/getting-started/sample-data.md). Load the data and connect to the `sample` database to run them.

## Pattern Matching Using the `matches_term` Function

In SQL statements, you can use the `matches_term` function to perform script-aware term/phrase matching, which is especially useful for log analysis. The `matches_term` function supports pattern matching on `String` type columns. You can also use the `@@` operator as a shorthand for `matches_term`. Here's an example of how it can be used:

```sql
-- Using matches_term function
SELECT ts, service, message FROM logs
WHERE matches_term(message, 'error')
ORDER BY ts LIMIT 3;

-- Using @@ operator (shorthand for matches_term)
SELECT ts, service, message FROM logs
WHERE message @@ 'error'
ORDER BY ts LIMIT 3;
```

Both queries return the same rows:

```text varies
+-------------------------+-----------+--------------------------------------------+
| ts                      | service   | message                                    |
+-------------------------+-----------+--------------------------------------------+
| 2026-12-01 00:05:56.722 | inventory | connection error: connection reset by peer |
| 2026-12-01 00:10:34.242 | inventory | connection error: connection reset by peer |
| 2026-12-01 00:10:54.802 | inventory | connection error: connection reset by peer |
+-------------------------+-----------+--------------------------------------------+
```

The `matches_term` function finds an exact character sequence and applies boundary rules based on the characters in the search term:

- `text`: The text column to search, which should contain textual data of type `String`.
- `term`: The search term or phrase, following these rules:
  - Case-sensitive matching
  - Terms containing CJK characters match as contiguous substrings without requiring word boundaries. CJK characters are Han, Hiragana, Katakana, Hangul, and Bopomofo characters, including the marks used inside their words, such as the prolonged sound mark `ー`.
  - Other terms follow word-boundary rules at each edge that is a letter or digit. If all letters and digits in the term are ASCII, such an edge cannot be adjacent to an ASCII letter or digit. If the term contains other letters or digits, such as `é`, such an edge cannot be adjacent to any letter or digit outside the CJK scripts; a CJK character next to it counts as a boundary.
  - Supports whole-word matching and phrase matching

`matches_term` can use the `bloom` full-text index, which is the default backend, to skip row groups that cannot contain the term. That index keeps one Bloom filter for every `granularity` rows and adds every token in those rows to it. The `inverted` backend records the rows that contain each term, so `matches_term` can skip individual rows. With `positions = 'true'`, the `inverted` backend also decides phrases from the index. See [Exact predicates on the inverted backend](/user-guide/manage-data/data-index.md#exact-predicates-on-the-inverted-backend). See [Choosing a granularity](/user-guide/manage-data/data-index.md#choosing-a-granularity) for how `granularity` trades rows read against row groups pruned.

## Query Statements

### Simple Term Matching

For terms without CJK characters, `matches_term` performs exact word matching. The match must have the boundaries described above or occur at the start or end of the text. This is particularly useful for finding specific error messages, status codes, version numbers, or paths in logs.

Error messages:
```sql
-- Using matches_term function
SELECT * FROM logs WHERE matches_term(message, 'error');

-- Using @@ operator
SELECT * FROM logs WHERE message @@ 'error';
```

Examples of matches and non-matches:
- ✅ "An error occurred!" - matches because "error" is a complete word
- ✅ "Critical error: system failure" - matches because "error" is bounded by space and colon
- ✅ "error-prone" - matches because "error" is bounded by hyphen
- ❌ "errors" - no match because "error" is part of a larger word
- ❌ "error123" - no match because "error" is followed by numbers
- ❌ "errorLogs" - no match because "error" is part of a camelCase word

File paths and commands:
```sql
-- Find specific command with path
SELECT * FROM logs WHERE matches_term(message, '/checkout') LIMIT 5;
```

Examples of matches and non-matches for '/checkout':
- ✅ "GET /app/checkout" - matches because "/checkout" is a complete term
- ✅ "Command: /checkout-retry" - matches because "/checkout" is bounded by hyphen
- ✅ "Command: /checkout" - matches because "/checkout" is at the end of the message
- ❌ "checkout" - no match because it's missing the leading slash
- ❌ "checkout/cart" - no match because "/checkout" is not a complete term

<AnchorAlias id="han-term-matching" />

### CJK Term Matching

Terms containing CJK characters use contiguous substring matching and do not require word boundaries. Chinese, Japanese, and Korean text follow the same rule.

```sql
SELECT * FROM logs WHERE matches_term(message, '手机');

SELECT * FROM logs WHERE matches_term(message, 'エラー');

SELECT * FROM logs WHERE matches_term(message, '오류');
```

The sample data has no CJK text, so these queries return no rows on it.

Examples of matches and non-matches:
- ✅ "登录手机号18888888888的动态key" - matches `'手机'` because it contains the exact substring
- ❌ "手持设备" - no match for `'手机'` because it does not contain the exact substring
- ✅ "接続エラーが発生しました" - matches `'エラー'` even though `が` follows it directly
- ✅ "연결 오류가 발생했습니다" - matches `'오류'` even though `가` follows it directly
- ❌ "エ ラー" - no match for `'エラー'` because the space breaks the substring

A term without CJK characters still needs word boundaries, but CJK characters next to it count as boundaries:
- ✅ "用户José登录" - matches `'José'`
- ✅ "ユーザーJoséがログイン" - matches `'José'`
- ❌ "用户Josée登录" - no match for `'José'` because it is followed by the letter `e`

### Multiple Term Searches

You can combine multiple `matches_term` conditions using the `OR` operator to search for logs containing any of several terms. This is useful when you want to find logs that might contain different variations of an error or different types of issues.

```sql
-- Using matches_term function
SELECT * FROM logs WHERE matches_term(message, 'critical') OR matches_term(message, 'error');

-- Using @@ operator
SELECT * FROM logs WHERE message @@ 'critical' OR message @@ 'error';
```

On the sample data, each query returns 353 rows.

This query will find logs containing either "critical" or "error" as complete words. Each term is matched independently, and the results include logs that match either condition.

Examples of matches and non-matches:
- ✅ "critical error: system failure" - matches both terms
- ✅ "An error occurred!" - matches "error"
- ✅ "critical failure detected" - matches "critical"
- ❌ "errors" - no match because "error" is part of a larger word
- ✅ "critical_errors" - matches "critical" because an underscore is a non-alphanumeric boundary

### Exclusion Searches

You can use the `NOT` operator with `matches_term` to exclude certain terms from your search results. This is useful when you want to find logs containing one term but not another.

```sql
-- Using matches_term function
SELECT * FROM logs WHERE matches_term(message, 'error') AND NOT matches_term(message, 'critical');

-- Using @@ operator
SELECT * FROM logs WHERE message @@ 'error' AND NOT message @@ 'critical';
```

On the sample data, each query returns 346 rows.

This query will find logs containing the word "error" but not containing the word "critical". This is particularly useful for filtering out certain types of errors or focusing on specific error categories.

Examples of matches and non-matches:
- ✅ "An error occurred!" - matches because it contains "error" but not "critical"
- ❌ "critical error: system failure" - no match because it contains both terms
- ❌ "critical failure detected" - no match because it contains "critical"

### Required Term Searches

You can use the `AND` operator to require that multiple terms be present in the log message. This is useful for finding logs that contain specific combinations of terms.

```sql
-- Using matches_term function
SELECT * FROM logs WHERE matches_term(message, 'critical') AND matches_term(message, 'error');

-- Using @@ operator
SELECT * FROM logs WHERE message @@ 'critical' AND message @@ 'error';
```

On the sample data, each query returns 7 rows.

This query will find logs containing both "critical" and "error" as complete words. Both conditions must be satisfied for a log to be included in the results.

Examples of matches and non-matches:
- ✅ "critical error: system failure" - matches because it contains both terms
- ❌ "An error occurred!" - no match because it only contains "error"
- ❌ "critical failure detected" - no match because it only contains "critical"

### Phrase Matching

The `matches_term` function can also match exact phrases, including those with spaces. This is useful for finding specific error messages or status updates that contain multiple words.

```sql
-- Using matches_term function
SELECT * FROM logs WHERE matches_term(message, 'provider timeout');

-- Using @@ operator
SELECT * FROM logs WHERE message @@ 'provider timeout';
```

This query will find logs containing the exact phrase "provider timeout" with proper boundaries. The entire phrase must match exactly, including the space between words.

Examples of matches and non-matches:
- ✅ "Alert: provider timeout detected" - matches because the phrase is properly bounded
- ✅ "provider timeout!" - matches because the phrase is properly bounded
- ❌ "provider-timeout" - no match because the words are separated by a hyphen instead of a space
- ❌ "provider timeout2023" - no match because the phrase is followed by numbers

### Case-Insensitive Matching

While `matches_term` is case-sensitive by default, you can achieve case-insensitive matching by converting the text to lowercase before matching.

```sql
-- Using matches_term function
SELECT * FROM logs WHERE matches_term(lower(message), 'warning');

-- Using @@ operator
SELECT * FROM logs WHERE lower(message) @@ 'warning';
```

This query will find logs containing the word "warning" regardless of its case. The `lower()` function converts the entire message to lowercase before matching.

Examples of matches and non-matches:
- ✅ "Warning: high temperature" - matches after case conversion
- ✅ "WARNING: system overload" - matches after case conversion
- ❌ "warned" - no match because it's a different word
- ❌ "warnings" - no match because it's a different word
