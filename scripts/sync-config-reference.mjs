// Generates reference/configuration-options.md from config/config.md in the GreptimeDB
// repository, at the tag set by `greptimedbVersion` in variables/.
//
// Usage: node scripts/sync-config-reference.mjs [nightly | <version>]...
// Without arguments, it updates Nightly and every versioned tree that has the page.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const PAGE = 'reference/configuration-options.md';
const ZH = 'i18n/zh/docusaurus-plugin-content-docs';
const SECTIONS = ['Standalone Mode', 'Frontend', 'Metasrv', 'Datanode', 'Flownode'];

const OBJECT_STORE_WAL = {
  'wal.durable_batch_wait':
    "How long after its first append a batch can be written to the object store in `durable` mode, ahead of `flush_interval`.<br/>It must be greater than 0 and at most `flush_interval`. To turn off early writes, set it to the value of `flush_interval`.<br/>Early writes can raise the throughput of writers that wait for each acknowledgement, and can increase the number of object requests.<br/>**It's only used when the provider is `experimental_object_store` and `ack_mode` is `durable`**.",
  'wal.durable_batch_wait_adaptive':
    "Whether GreptimeDB decides at run time if batches can be written after `durable_batch_wait`.<br/>- `true`: GreptimeDB measures the write throughput and uses early writes when they raise it.<br/>- `false`: batches can always be written after `durable_batch_wait`.<br/>**It's only used when the provider is `experimental_object_store` and `ack_mode` is `durable`**.",
  'wal.compress_segments':
    "Whether to compress WAL objects with LZ4.<br/>After the first start with `true`, versions without this option cannot open the WAL, even if nothing else was written. Set it to `false` before the first start of the upgraded version if an older version may still read the WAL. With `false`, v1.4 pre-releases from v1.4.0-beta.1 on can read it.<br/>To go back to a version without this option after using `true`, follow the steps in the comments of `compress_segments` in the example configuration file before you start the older version.<br/>**It's only used when the provider is `experimental_object_store`**.",
};

// Descriptions that replace the ones in config.md, keyed by section and option.
const DESCRIPTIONS = {
  ...Object.fromEntries(
    ['Standalone Mode', 'Datanode'].flatMap((section) =>
      Object.entries(OBJECT_STORE_WAL).map(([key, description]) => [`${section}/${key}`, description]),
    ),
  ),
  'Metasrv/wal.prefix':
    'The root prefix of the `experimental_object_store` WAL in GreptimeDB Enterprise.<br/>Use the same prefix and shared object storage as the Datanodes.',
};

const LOCALES = {
  en: {
    header: ['Option', 'Type', 'Default', 'Description'],
    intro: (tag) => `---
keywords: [configuration reference, configuration options, TOML, standalone, frontend, metasrv, datanode, flownode]
description: All GreptimeDB configuration options for standalone, Frontend, Metasrv, Datanode, and Flownode, with types and default values.
---

# Configuration Options

This page lists the configuration options of each component in GreptimeDB \`${tag}\`. It is generated from the [example configuration files](https://github.com/GreptimeTeam/greptimedb/tree/${tag}/config).

Options are grouped by TOML table: \`addr\` under \`http\` is the key \`addr\` in the \`[http]\` table. For how to set options in a file, in environment variables, or with Helm, and for guidance on common options, see [Configuration](/user-guide/deployments-administration/configuration.md).
`,
  },
  zh: {
    header: ['配置项', '类型', '默认值', '说明'],
    intro: (tag) => `---
keywords: [配置参考, 配置项, TOML, 单机版, Frontend, Metasrv, Datanode, Flownode]
description: GreptimeDB 单机版、Frontend、Metasrv、Datanode 和 Flownode 的全部配置项，包括类型和默认值。
---

# 配置项参考

本页列出 GreptimeDB \`${tag}\` 各组件的配置项，由[示例配置文件](https://github.com/GreptimeTeam/greptimedb/tree/${tag}/config)生成，说明一栏保留配置文件中的英文注释。

配置项按 TOML 表分组：\`http\` 一节的 \`addr\` 即 \`[http]\` 表中的 \`addr\` 键。如何通过配置文件、环境变量或 Helm 设置配置项，以及常用配置项的使用说明，参见[配置 GreptimeDB](/user-guide/deployments-administration/configuration.md)。
`,
  },
};

// Escapes MDX syntax outside code spans and normalizes line breaks to <br/>.
function escapeMdx(line) {
  return line
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/<br\s*\/?>/gi, '<br/>').replace(/<(?!br\/>)|[{}]/g, '\\$&')))
    .join('');
}

// Returns component -> rows of { key, type, defaultValue, description }.
function parseComponents(source) {
  const components = new Map();
  let section;
  for (const line of source.split('\n')) {
    const heading = line.match(/^#{2,3} (.+)$/);
    if (heading) {
      section = heading[1].trim();
    } else if (line.startsWith('| `')) {
      const cells = line.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim());
      if (cells.length !== 4) throw new Error(`Expected 4 cells: ${line}`);
      const [rawKey, type, defaultValue, sourceDescription] = cells;
      const key = rawKey.replaceAll('`', '');
      const description = DESCRIPTIONS[`${section}/${key}`] ?? sourceDescription;
      if (!components.has(section)) components.set(section, []);
      components.get(section).push({ key, type, defaultValue, description });
    }
  }
  const found = [...components.keys()];
  if (found.join() !== SECTIONS.join()) {
    throw new Error(
      `config.md has sections ${found.join(', ')}; expected ${SECTIONS.join(', ')}. Update SECTIONS in scripts/sync-config-reference.mjs.`,
    );
  }
  return components;
}

// Groups options by TOML table. A row whose key has nested keys describes the table itself.
function groupByTable(rows) {
  const tables = new Map([['', { options: [] }]]);
  const tableOf = (name) => {
    if (!tables.has(name)) tables.set(name, { options: [] });
    return tables.get(name);
  };
  for (const row of rows) {
    if (rows.some(({ key }) => key.startsWith(`${row.key}.`))) {
      tableOf(row.key).description = row.description;
    } else {
      const dot = row.key.lastIndexOf('.');
      tableOf(row.key.slice(0, Math.max(dot, 0))).options.push({ ...row, key: row.key.slice(dot + 1) });
    }
  }
  return tables;
}

function render(locale, tag, components) {
  const { header, intro } = LOCALES[locale];
  const parts = [intro(tag)];
  for (const [section, rows] of components) {
    const component = section.replace(' Mode', '');
    parts.push(`## ${component}\n`);
    for (const [table, { description, options }] of groupByTable(rows)) {
      if (!options.length) continue;
      if (table) {
        // Tables repeat across components, so each heading needs an explicit ID.
        const id = `${component}-${table}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        parts.push(`### \`${table}\` {#${id}}\n`);
      }
      if (description && description !== '--') parts.push(`${escapeMdx(description)}\n`);
      const lines = options.map(
        (o) => `| \`${o.key}\` | ${o.type} | ${escapeMdx(o.defaultValue)} | ${escapeMdx(o.description)} |`,
      );
      parts.push(`| ${header.join(' | ')} |\n| --- | --- | --- | --- |\n${lines.join('\n')}\n`);
    }
  }
  return parts.join('\n');
}

function treesOf(version) {
  return version === 'nightly'
    ? { en: 'docs', zh: `${ZH}/current` }
    : { en: `versioned_docs/version-${version}`, zh: `${ZH}/version-${version}` };
}

function defaultVersions() {
  const versioned = readdirSync('versioned_docs')
    .filter((dir) => dir.startsWith('version-') && existsSync(`versioned_docs/${dir}/${PAGE}`))
    .map((dir) => dir.replace('version-', ''));
  return ['nightly', ...versioned];
}

const args = process.argv.slice(2);
for (const version of args.length ? args : defaultVersions()) {
  const variables = readFileSync(`variables/variables-${version}.ts`, 'utf8');
  const tag = variables.match(/greptimedbVersion: '([^']+)'/)[1];
  const url = `https://raw.githubusercontent.com/GreptimeTeam/greptimedb/${tag}/config/config.md`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const components = parseComponents(await response.text());
  for (const [locale, tree] of Object.entries(treesOf(version))) {
    writeFileSync(`${tree}/${PAGE}`, render(locale, tag, components));
    console.log(`${tree}/${PAGE} (${tag})`);
  }
}
