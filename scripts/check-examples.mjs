#!/usr/bin/env node
// Runs the SQL examples in the documentation against a GreptimeDB instance.
//
//   node scripts/check-examples.mjs --disposable --root docs [--page reference/sql/insert.md] [--verbose]
//
// Examples drop databases, tables, and flows. Start an empty instance for this script and
// pass --disposable to confirm that its data can be lost.
//
// Pages are listed in scripts/check-examples.json. Each page runs top to bottom
// in its own database, once per protocol, so examples can build on earlier ones.
//   run     every example must succeed
//   parse   reference pages whose examples use tables that the page does not create;
//           errors about missing or existing objects are accepted, all other errors fail
//   sample  pages from the two lists above that use the sample data in static/sample-data.
//           The data is loaded into the page's database first, and a ```text block that
//           directly follows an example must match the result that the mysql client prints
//
// Fence options, written after the language, change how a block is run:
//
//   ```sql no-run          syntax templates and examples that need an external system
//   ```sql expect-error    statements that the page documents as rejected
//   ```sql only=mysql      http, mysql, or postgres; comma-separated for several
//   ```text varies         output that differs between runs and is not compared
//
// Connection settings: GREPTIMEDB_HOST, GREPTIMEDB_HTTP_PORT, GREPTIMEDB_MYSQL_PORT,
// GREPTIMEDB_POSTGRES_PORT. The mysql and psql clients must be on PATH.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const PROTOCOLS = ['http', 'mysql', 'postgres'];
const { values: args } = parseArgs({
  options: {
    root: { type: 'string', default: 'docs' },
    page: { type: 'string', multiple: true },
    verbose: { type: 'boolean', default: false },
    disposable: { type: 'boolean', default: false },
  },
});

if (!args.disposable) {
  console.error('The examples drop databases and flows. Use an empty instance and pass --disposable.');
  process.exit(2);
}

const host = process.env.GREPTIMEDB_HOST ?? '127.0.0.1';
const httpPort = process.env.GREPTIMEDB_HTTP_PORT ?? '4000';
const mysqlPort = process.env.GREPTIMEDB_MYSQL_PORT ?? '4002';
const postgresPort = process.env.GREPTIMEDB_POSTGRES_PORT ?? '4003';

const listFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-examples.json');
const config = JSON.parse(readFileSync(listFile, 'utf8'));
const pages = [...config.run, ...config.parse].filter(page => !args.page || args.page.includes(page));
const EXPECTED_WHEN_PARSING = /\b(table|view|flow|database|schema|object store) not found|failed to find (schema|table route)|already exists|missing source tables/i;

function extractBlocks(markdown) {
  const blocks = [];
  let open = null;
  markdown.split('\n').forEach((line, index) => {
    if (open) {
      const close = line.match(/^\s*(`{3,})\s*$/);
      if (close && close[1].length >= open.fence.length) {
        blocks.push(open);
        open = null;
      } else {
        open.lines.push(line.slice(Math.min(open.indent, line.length - line.trimStart().length)));
      }
      return;
    }
    const start = line.match(/^(\s*)(`{3,})(\w*)\s*(.*)$/);
    if (start) {
      open = {
        indent: start[1].length,
        fence: start[2],
        language: start[3].toLowerCase(),
        options: start[4].split(/\s+/).filter(Boolean),
        line: index + 1,
        lines: [],
      };
    }
  });
  const text = markdown.split('\n');
  return blocks.flatMap(({ language, line, options, lines }, index) => {
    if (language !== 'sql') return [];
    const next = blocks[index + 1];
    const follows = next?.language === 'text' && !next.options.includes('varies')
      && text.slice(line + lines.length + 1, next.line - 1).every(between => !between.trim());
    return [{ line, options, sql: lines.join('\n').trim(), output: follows ? next.lines.join('\n') : null }];
  });
}

function tableRows(output, ordered) {
  const rows = output.split('\n').filter(line => line.trim().startsWith('|'))
    .map(line => line.trim().split('|').map(cell => cell.trim()).join('|'));
  return ordered ? rows : [rows[0], ...rows.slice(1).sort()];
}

function compareOutput(database, sql, expected) {
  const result = spawnSync('mysql', ['-h', host, '-P', mysqlPort, '-t', '--skip-comments', database], { input: sql, encoding: 'utf8', timeout: 60_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) return result.stderr.trim();
  const ordered = /order\s+by|^\s*tql/i.test(sql);
  const [want, got] = [expected, result.stdout].map(output => tableRows(output, ordered).join('\n'));
  return want === got ? null : `the output differs from the page:\n${result.stdout}`;
}

// Splits a block on semicolons outside quotes and comments.
function splitStatements(sql) {
  const tokens = sql.match(/'(?:[^'\\]|\\.|'')*'|"[^"]*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\/|;|[\s\S]/g) ?? [];
  const statements = [''];
  for (const token of tokens) {
    if (token === ';') statements.push('');
    else if (!/^(--|\/\*)/.test(token)) statements[statements.length - 1] += token;
  }
  return statements.map(statement => statement.trim()).filter(Boolean);
}

function client(command, argv, input) {
  const result = spawnSync(command, argv, { input, encoding: 'utf8', timeout: 60_000 });
  if (result.error) throw result.error;
  return result.status === 0 ? null : (result.stderr || result.stdout).trim();
}

const run = {
  async http(database, sql) {
    const response = await fetch(`http://${host}:${httpPort}/v1/sql?db=${database}`, {
      method: 'POST',
      body: new URLSearchParams({ sql }),
      signal: AbortSignal.timeout(60_000),
    });
    const body = await response.text();
    try {
      return JSON.parse(body).error ?? (response.ok ? null : body);
    } catch {
      return `HTTP ${response.status}: ${body.slice(0, 200)}`;
    }
  },
  mysql: (database, sql) => client('mysql', ['-h', host, '-P', mysqlPort, '-N', '-B', '--skip-comments', database], sql),
  postgres: (database, sql) =>
    client('psql', ['-h', host, '-p', postgresPort, '-d', database, '-X', '-q', '-v', 'ON_ERROR_STOP=1'], sql),
};

const sampleDir = path.join(path.dirname(listFile), '../static/sample-data');
const SAMPLE_FILES = [
  ['logs.ndjson.gz', '/v1/ingest?table=logs&pipeline_name=greptime_identity&custom_time_index=ts;epoch;ms', 'application/x-ndjson'],
  ['metrics.pb.gz', '/v1/otlp/v1/metrics', 'application/x-protobuf'],
  ['traces.pb.gz', '/v1/otlp/v1/traces', 'application/x-protobuf'],
];

async function loadSampleData(database) {
  for (const [file, url, contentType] of SAMPLE_FILES) {
    const response = await fetch(`http://${host}:${httpPort}${url}`, {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        'Content-Encoding': 'gzip',
        'X-Greptime-DB-Name': database,
        ...(file.startsWith('traces') && { 'X-Greptime-Pipeline-Name': 'greptime_trace_v2' }),
      },
      body: readFileSync(path.join(sampleDir, file)),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`cannot load ${file}: HTTP ${response.status}: ${await response.text()}`);
  }
}

// Databases, flows, and objects in `public` are visible to every page, so each run removes the ones it created.
async function listGlobals() {
  const query = async sql => {
    const response = await fetch(`http://${host}:${httpPort}/v1/sql`, { method: 'POST', body: new URLSearchParams({ sql }) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body.output[0].records.rows.map(([name]) => name);
  };
  return {
    FLOW: await query('SELECT flow_name FROM information_schema.flows'),
    VIEW: await query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'VIEW'"),
    TABLE: await query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"),
    DATABASE: await query('SELECT schema_name FROM information_schema.schemata'),
  };
}

async function dropCreatedSince(before) {
  const after = await listGlobals();
  for (const kind of ['FLOW', 'VIEW', 'TABLE', 'DATABASE']) {
    for (const name of after[kind].filter(item => !before[kind].includes(item))) {
      const error = await run.http('public', `DROP ${kind} "${name}"`);
      if (error) throw new Error(`cannot drop ${kind} ${name}: ${error}`);
    }
  }
}

let failed = 0;
let executed = 0;
for (const page of pages) {
  const file = path.join(args.root, page);
  if (!existsSync(file)) {
    console.error(`${file}: listed in check-examples.json but does not exist`);
    failed += 1;
    continue;
  }
  const blocks = extractBlocks(readFileSync(file, 'utf8'));
  for (const protocol of PROTOCOLS) {
    const database = `docs_${page.replace(/\W+/g, '_')}_${protocol}`.toLowerCase();
    const before = await listGlobals();
    const setup = await run.http('public', `CREATE DATABASE ${database}`);
    if (setup) throw new Error(`cannot create ${database}: ${setup}`);
    const usesSample = config.sample.includes(page);
    if (usesSample) await loadSampleData(database);
    for (const { line, options, sql, output } of blocks) {
      if (options.includes('no-run') || !sql) continue;
      const only = options.find(option => option.startsWith('only='))?.slice(5).split(',');
      if (only && !only.includes(protocol)) continue;
      const expected = options.includes('expect-error');
      const checkOutput = usesSample && output;
      const parseOnly = config.parse.includes(page) && !expected && !checkOutput;
      // A client stops at the first error, so parse pages send one statement at a time.
      let error = null;
      if (checkOutput && protocol === 'mysql') {
        error = compareOutput(database, sql, output);
      } else {
        // Each one repeats the USE and SET statements before it, because every call opens a new session.
        let session = '';
        for (const statement of parseOnly ? splitStatements(sql) : [sql]) {
          error = await run[protocol](database, session + statement);
          if (/^(USE|SET)\b/i.test(statement)) session += `${statement};\n`;
          if (error && parseOnly && EXPECTED_WHEN_PARSING.test(error)) error = null;
          if (error) break;
        }
      }
      executed += 1;
      if (Boolean(error) !== expected) {
        failed += 1;
        console.error(`${file}:${line} [${protocol}] ${error ?? 'expected an error, but the example succeeded'}`);
      } else if (args.verbose) {
        console.log(`${file}:${line} [${protocol}] ok`);
      }
    }
    await dropCreatedSince(before);
  }
}

console.log(`${executed} example runs, ${failed} failed`);
process.exit(failed || !executed ? 1 : 0);
