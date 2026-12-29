# Contributing to GreptimeDB Docs

Contributions to the GreptimeDB documentation are welcome. Use an issue to
report incorrect, missing, or outdated documentation. Use a pull request for a
concrete fix or new document.

For GreptimeDB product bugs and feature requests, use the
[GreptimeDB repository](https://github.com/GreptimeTeam/greptimedb/issues).

## Before you start

- Find the documentation version and language affected by the change.
- Read the existing page and nearby pages before changing structure or links.
- Verify technical claims against the applicable GreptimeDB release.
- Keep a pull request focused on one logical change.

## Set up the project

Use Node.js 22 and pnpm 8.6.0 to match the main build CI. `package.json`
currently allows Node.js 18 or newer.

```shell
pnpm install
```

Common commands:

| Task | Command |
| --- | --- |
| Preview English | `pnpm start` |
| Preview Chinese | `pnpm start:zh` |
| Build English | `pnpm build` |
| Build Chinese | `DOC_LANG=zh pnpm build` |
| Check English links and anchors | `DOC_LANG=en pnpm check:links` |
| Check Chinese links and anchors | `DOC_LANG=zh pnpm check:links` |
| Run unit tests | `pnpm test` |
| Run TypeScript checks | `pnpm typecheck` |

`DOC_LANG` selects the locale. The repository enables pnpm pre/post scripts, so
normal start and build commands run `pnpm sync-skill` first. The strict link
commands build Nightly and every released documentation version from 1.0
onward.

Use pnpm. Dependency changes should update `pnpm-lock.yaml`; documentation-only
changes must not touch lockfiles.

## Repository layout

- `docs/`: English Nightly docs for unreleased changes.
- `versioned_docs/version-<version>/`: English docs for released versions.
- `i18n/zh/docusaurus-plugin-content-docs/current/`: Chinese Nightly docs.
- `i18n/zh/docusaurus-plugin-content-docs/version-<version>/`: Chinese released
  docs.
- `sidebars.ts`, `versioned_sidebars/`, and
  `i18n/zh/docusaurus-plugin-content-docs/*.json`: navigation.
- `variables/`: version-specific values for `VAR::<name>` placeholders.
- `src/`: Docusaurus components, theme overrides, plugins, and scripts.
- `scripts/`: the SQL example checker, backport, and the generators for the
  configuration reference and the sample data.
- `skills/`: sources for published GreptimeDB agent skills.
- `static/`: images, downloads, and generated skill copies. `static/sample-data/`
  holds the data that `getting-started/sample-data.md` loads.
- `blog/`: release notes.

`versions.json` lists released documentation versions with the newest first.

The newest version is not automatically the one served at the site root: a
documentation version is usually cut before its GreptimeDB release reaches GA.
The root version is the newest one whose `variables/variables-<version>.ts`
sets `greptimedbVersion` to a stable release, so a version pinned to a
pre-release tag (for example `v1.2.0-beta.1`) is served under `/<version>/`,
carries an "unreleased" banner and is excluded from the sitemap. Bumping that
file to the GA release promotes the version to the root, with no other change
needed. Set the real pre-release tag in `variables-<version>.ts` right after
cutting a version whose release is not GA yet — the bump script writes
`v<version>.0`, which would otherwise move the root to unreleased docs.

### Navigation

The sidebar groups pages by user task. Put a new page in the section that
matches what the reader wants to do:

| Section | Content | Main directories under `docs/` |
| --- | --- | --- |
| Get Started | Installation, quick start, evaluation, and tutorials | `getting-started/`, `tutorials/` |
| Concepts | What GreptimeDB is and how its parts fit together. Keep these pages short, and link to guides and reference pages for commands, options, and limits | `user-guide/concepts/` |
| Guides | Ingesting, querying, and modeling data | `user-guide/` |
| Migrate to GreptimeDB | One page for each source system | `user-guide/migrate-to-greptimedb/` |
| Deploy & Operate | Planning, deployment, security, monitoring, backup, and upgrades | `user-guide/deployments-administration/` |
| Reference | SQL, protocols, Pipeline, configuration options, and command lines | `reference/` |
| GreptimeDB Enterprise | Use, configuration, user-visible behavior, limits, and procedures of Enterprise features | `enterprise/` |
| Resources | FAQ, version information, release notes, and the contributor guide | `faq-and-others/`, `contributor-guide/` |

The section and the directory of a page can differ. To move a page in the
sidebar, edit `sidebars.ts` and leave the file where it is, so that its URL
stays the same.

## Add or update documentation

Use `docs/` and the Chinese `current/` tree for unreleased features. Update a
released version only when the change is valid for that GreptimeDB release.
When adding or expanding user-facing documentation, update the corresponding
Chinese page in the same pull request. Keep English and Chinese aligned in
meaning, but write each language naturally.

New pages require front matter and an H1:

```markdown
---
keywords: [GreptimeDB, documentation]
description: A short description of the page.
---

# Page title
```

Add English Nightly pages to `sidebars.ts`. Update the corresponding
versioned sidebar or Chinese sidebar JSON when the same structural change
applies there.

When moving or deleting a page:

- Update every sidebar that references it.
- Update inbound links in the affected versions and languages.
- Preserve established routes or anchors when external links may depend on
  them. Add a redirect for a removed route to `createRedirects` in
  `docusaurus.config.ts`.
- Update the page path in `scripts/check-examples.json` if the page is listed
  there.

Versioned docs are user-facing sources, not disposable generated files. When
creating a version, keep `versions.json`, `versioned_docs/`,
`versioned_sidebars/`, the matching Chinese directory and sidebar JSON, and
`variables/variables-<version>.ts` consistent.

## Review upgrade guidance when releasing or backporting

Run this review when cutting a documentation version, promoting a pre-release
to stable, or documenting a feature backported from Nightly. Copying the
Nightly tree or changing the version variable does not verify release coverage.

- [ ] Read the English Nightly upgrade guide at
  `docs/user-guide/deployments-administration/upgrade.md`, its per-release
  pages under `upgrade/`, and their Chinese counterparts under
  `i18n/zh/docusaurus-plugin-content-docs/current/`, especially entries under "Unreleased Nightly" or with Nightly-only wording.
- [ ] Verify each entry against the target GreptimeDB release tag, release-branch
  implementation, or authoritative release notes. A merge to `main` does not
  prove inclusion in a stable release. Record the evidence in the PR description.
- [ ] For included changes, move the entry into the appropriate release-specific
  upgrade section in **both the Nightly guide and the target versioned guide**,
  in English and Chinese. Replace Nightly-only wording with the applicable
  release and update related configuration references and links. For a backport,
  state the first patch release that includes the change; do not imply it applies
  to earlier patches covered by the same documentation version.
- [ ] Leave changes that are not included under Nightly, and remove any such
  entries copied into the target versioned guide. If inclusion is uncertain,
  resolve it before publishing the release guidance rather than guessing.
- [ ] Preserve published heading anchors when moving or renaming sections. Remove
  an empty unreleased section only after handling its published anchors and
  inbound links according to the links-and-anchors guidance below.
- [ ] Review the final English and Chinese guides together and run both strict
  link checks, which also build the affected locales. In the PR description,
  summarize which entries were moved, retained as unreleased, or excluded from
  the target version; explicitly note if no changes were needed.

## Reference snippets

Add an English Nightly category to `sidebars.ts`:

```typescript
{
  type: 'category',
  label: 'Category name',
  items: ['path/to/page'],
}
```

For Chinese navigation, add a matching translation to
`i18n/zh/docusaurus-plugin-content-docs/current.json`. The key must use the
English category label from `sidebars.ts`:

```json
{
  "sidebar.docs.category.Category name": {
    "message": "Translated category name",
    "description": "The label for category Category name in sidebar docs"
  }
}
```

Reuse Markdown content through an MDX import:

```mdx
import SharedContent from './shared-content.md'

<SharedContent />
```

Version variable filenames must match their documentation directories. For
example, pages under `versioned_docs/version-1.2/` use
`variables/variables-1.2.ts`; Nightly pages use
`variables/variables-nightly.ts`.

Add release notes under `blog/`. Follow the filename, front matter, and section
structure of the newest release note.

## Writing guidelines

- Use plain, direct English without marketing filler.
- Write Chinese naturally for Chinese developers; avoid literal translation.
- Keep commands, SQL, configuration keys, API names, and examples exact and
  copy-pasteable.
- State which release a version-specific feature or option applies to.
- Use the terms in [Terminology](#terminology).
- On overview and concept pages, open each answer with the capability, follow
  with a number or an example, then give the condition that applies and the
  approach that works.
- On reference and compatibility pages, state whether something is supported
  and link the alternative when it is not.
- On SQL statement pages, use this order and omit empty sections: purpose,
  Syntax, Parameters, Examples, Privileges, Limitations, See also.
- On procedure pages, use this order: prerequisites, steps, verification,
  rollback or cleanup. Put data-loss conditions before the command they apply
  to.
- In SQL, write strings in single quotes, quote identifiers that are reserved
  words, and write intervals as `'1 hour'::INTERVAL`.
- Take SDK code from the examples in the SDK repository.
- Write version requirements as "Since vX.Y". Leave change history to the
  release notes.
- Link the public source of each benchmark or customer number, and state the
  data set, version, or hardware it applies to.

### Terminology

Configuration keys, commands, and code keep their original spelling. For
concepts, use these terms:

| English | Chinese | Usage |
| --- | --- | --- |
| you | 你 | Do not use 您. Omit the pronoun where possible. |
| Region | Region | A shard of a table. Use 区域 only for a geographic region. |
| partition | 分区 | |
| Tag column | Tag 列 | Use 标签 only for a Prometheus or Loki label. |
| Field column | Field 列 | Use 字段 only for a JSON or log field. |
| time index | 时间索引 | `TIME INDEX` in SQL syntax. |
| time series | 时间序列 | |
| Flow; continuous aggregation | Flow；持续聚合 | Flow is the object, 持续聚合 the capability. |
| Pipeline | Pipeline | |
| Frontend, Datanode, Metasrv, Flownode | Same as English | Capitalize the first letter. |
| standalone mode, cluster mode | 单机模式、集群模式 | |
| skipping index | 跳数索引 | |
| inverted index | 倒排索引 | |
| full-text index | 全文索引 | |
| authentication | 认证 | |
| authorization | 授权 | |
| metrics, logs, traces | 指标、日志、链路追踪 | A single trace is Trace in Chinese. |
| Dashboard; dashboard | 控制台；仪表盘 | 控制台 is the product UI, 仪表盘 a page of charts. |
| compaction | compaction | Use 压缩 only for data compression. |
| flush | flush | |
| append-only table | append-only 表 | |
| Remote WAL | Remote WAL | |
| ingest, write | 写入 | Do not use 摄取 or 摄入. |
| workload | 负载 | 工作负载 for Kubernetes workloads. |
| cache | 缓存 | |
| metadata | 元数据 | |
| disaster recovery | 灾难恢复 | |
| InfluxDB line protocol | InfluxDB 行协议 | |
| GreptimeDB Enterprise | GreptimeDB 企业版 | |
| TQL (Telemetry Query Language) | TQL（Telemetry Query Language） | |

## SQL examples

CI runs the SQL examples of Nightly and v1.4, in English and Chinese, against
the GreptimeDB version set in `variables/`. Each page runs from top to bottom in
its own database, once over HTTP, once with `mysql`, and once with `psql`, so an
example can use the tables that earlier examples on the page create.

Only the pages listed in `scripts/check-examples.json` are checked. Add a new
page that contains SQL to one of the first two lists:

| List | Use it for |
| --- | --- |
| `run` | Pages that create the tables they use. Every example must succeed. |
| `parse` | Pages whose examples use tables that the page does not create. Errors about missing or existing objects are accepted, and all other errors fail. |
| `sample` | Pages from the lists above that query the sample data. The data is loaded first, and a `text` block directly after an example must match the query result. |

A listed page must exist in all four trees: `docs/`,
`versioned_docs/version-1.4/`, and their Chinese counterparts.

To change how a block is checked, add an option after the language:

| Fence | Effect |
| --- | --- |
| `` ```sql no-run `` | Not run. Use it for syntax templates and for examples that need an external system, such as object storage. |
| `` ```sql expect-error `` | Must fail. Use it for statements that the page describes as rejected. |
| `` ```sql only=mysql `` | Runs only over the listed protocols: `http`, `mysql`, or `postgres`, separated by commas. |
| `` ```text varies `` | Output that differs between runs. It is not compared with the result. |

The options do not appear on the rendered page. Use the same options in the
English and Chinese pages. If an example fails, fix the example. Do not add
`no-run` to hide an error.

To run the check locally, install the `mysql` and `psql` clients and start an
empty GreptimeDB instance of the version set in `variables/`. The examples drop
databases, tables, and flows, so never point the script at an instance whose
data you need:

```shell
# All listed pages in English Nightly
node scripts/check-examples.mjs --disposable --root docs

# One page in Chinese Nightly
node scripts/check-examples.mjs --disposable \
  --root i18n/zh/docusaurus-plugin-content-docs/current \
  --page reference/sql/insert.md --verbose
```

Set `GREPTIMEDB_HOST`, `GREPTIMEDB_HTTP_PORT`, `GREPTIMEDB_MYSQL_PORT`, and
`GREPTIMEDB_POSTGRES_PORT` if the instance does not use `127.0.0.1` and the
default ports.

When cutting a documentation version, add it to the matrix and the path filters
in `.github/workflows/check-examples.yml`.

## Links and anchors

Include the `.md` extension in links to documentation source files:

```markdown
[Ingest data](/user-guide/ingest-data/overview.md)
```

Root-relative documentation paths keep readers in their current documentation
version.

Read the source paragraph and destination section before changing a link. A
link can intentionally land on an overview or option section that sends readers
to a detailed page. A green link checker proves that the target exists, not
that it is the right target.

Heading slugs are public URLs. When a heading is renamed or translated but the
section still represents the same concept, preserve the established anchor
with the global `AnchorAlias` component:

```mdx
<AnchorAlias id="upload-a-pipeline" />

## Upload the Pipeline
```

Place the alias immediately before the exact heading it represents. Keep IDs
unique within the page. Do not import `AnchorAlias` in a document; it is
registered globally. Do not add or move an alias only to silence the checker.

For a page title, place the alias after the `#` heading. Docusaurus does not
detect a title that follows a component, and shows the file name in the sidebar
and the browser tab instead.

Run both strict link commands after changing links, headings, routes, versions,
localization, or MDX anchor handling.

## Images and shared content

Put site assets under `static/` and reference them from the site root:

```markdown
![Diagram](/img/example.drawio.svg)
```

Use [`static/img/example.drawio.svg`](static/img/example.drawio.svg) as the
style reference for diagrams.

Docusaurus MDX supports shared Markdown imports and tabs. Reuse the existing
patterns near the page you are editing instead of introducing a second
convention.

## Variables and generated files

Use `VAR::<name>` for version-specific values. Define the value in the matching
file under `variables/`.

Do not edit generated outputs:

- Edit `skills/<name>/SKILL.md`, not `static/SKILL.md` or `static/skills/**`.
  `pnpm sync-skill` regenerates the static copies.
- Do not edit `build/`, `.docusaurus/`, or JavaScript transpiled from tracked
  TypeScript.
- Generate `docs/reference/sql/functions/df-functions.md` with
  `ruby src/misc/update_functions.rb`, then update the matching localized file.
- Generate `reference/configuration-options.md` with `pnpm sync-config-reference`
  after `greptimedbVersion` changes in `variables/`. The Nightly and patch
  version workflows run it. A new minor version starts with the Nightly copy,
  because its release tag may not exist yet. Fix option descriptions in the GreptimeDB repository, in
  `config/*.example.toml`.
- Generate `static/sample-data/` with `node scripts/generate-sample-data.mjs`.
  Pages show query results from this data, so run the SQL example check after a
  change and update the results.

## Backport Nightly changes

The backport script applies the last commit from the English and Chinese
Nightly trees to the latest released documentation version.

```shell
pnpm backport:dry
pnpm backport
```

Run the dry run first and inspect the result. The script cannot determine
whether a change is valid for the target release. Use `pnpm backport --help`
for additional options.
Apply the upgrade-guidance review above even when the backported diff does not
include the upgrade guide itself.

## Before opening a pull request

1. Review the complete diff for unintended versions, languages, generated
   files, and lockfile changes.
2. Run `git diff --check`.
3. Build each affected language.
4. Run both strict link commands for link, heading, route, version,
   localization, or MDX changes.
5. Run the [SQL example check](#sql-examples) for the pages whose SQL you
   changed.
6. Run `pnpm test` and `pnpm typecheck` for components, plugins, theme, or
   configuration changes.
7. Check the rendered sidebar after navigation changes.
8. Use a [Conventional Commit](https://www.conventionalcommits.org/) style PR
   title and fill in the pull request template.

CI checks the build, links, unit tests, SQL examples, Markdown, spelling, front matter for
documentation pages, and the PR title. Build success does not replace manual
review of technical claims and link destinations.
