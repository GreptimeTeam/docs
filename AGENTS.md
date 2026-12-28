# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` imports this
file. Also read `.local/AGENTS.md` or `.local/CLAUDE.md` when present; those
files contain untracked, machine-local instructions.

[`CONTRIBUTING.md`](CONTRIBUTING.md) is the source of truth for contribution
workflow, document structure, links, images, placeholders, and reference
snippets. Read it before editing.

## Setup and commands

Use Node.js 22 and pnpm 8.6.0 to match the main build CI. `package.json`
currently allows Node.js 18 or newer.

| Task | Command |
| --- | --- |
| Install dependencies | `pnpm install` |
| Preview English | `pnpm start` |
| Preview Chinese | `pnpm start:zh` |
| Build English | `pnpm build` |
| Build Chinese | `DOC_LANG=zh pnpm build` |
| Check English links and anchors | `DOC_LANG=en pnpm check:links` |
| Check Chinese links and anchors | `DOC_LANG=zh pnpm check:links` |
| Run unit tests | `pnpm test` |
| Run TypeScript checks | `pnpm typecheck` |
| Check the SQL examples of a page | `node scripts/check-examples.mjs --disposable --root docs --page <path>` |
| Regenerate the configuration reference | `pnpm sync-config-reference` |
| Preview the latest-version backport | `pnpm backport:dry` |
| Apply the latest-version backport | `pnpm backport` |

`DOC_LANG` selects the locale. The repository enables pnpm pre/post scripts;
`prestart` and `prebuild` run `pnpm sync-skill`. Use the package scripts so
local and CI builds include the same generated skill content.

Use pnpm. Dependency changes should update `pnpm-lock.yaml`; docs-only changes
must not touch lockfiles.

## Repository map

- `docs/`: English Nightly docs for unreleased changes.
- `versioned_docs/version-<version>/`: English released docs.
- `i18n/zh/docusaurus-plugin-content-docs/current/`: Chinese Nightly docs.
- `i18n/zh/docusaurus-plugin-content-docs/version-<version>/`: Chinese released
  docs.
- `sidebars.ts`, `versioned_sidebars/`, and the JSON files under
  `i18n/zh/docusaurus-plugin-content-docs/`: navigation.
- `variables/`: version-specific `VAR::<name>` values.
- `src/`: Docusaurus components, theme overrides, plugins, and scripts.
- `scripts/`: SQL example checker, backport, and content generators.
- `skills/`: source files for published agent skills.
- `static/`: site assets and generated skill copies.
- `blog/`: release notes.

The sidebar groups pages by user task. See
[Navigation](CONTRIBUTING.md#navigation) for the section a new page belongs to.

## Rules agents must follow

- Decide the version and language scope before editing. Use `docs/` and the
  Chinese `current/` tree for unreleased features. Change a released version
  only when the content is valid for that GreptimeDB release.
- Treat versioned docs as user-facing source files, not disposable generated
  output. When adding or expanding user-facing documentation, update the
  corresponding Chinese page in the same PR. Keep English and Chinese aligned
  in meaning, but write each language naturally.
- Verify version-sensitive claims against the applicable release, source code,
  or an authoritative reference. Do not infer behavior from a nearby page or a
  newer documentation version.
- Read the source paragraph and destination section before changing a link. A
  green link checker proves that the target exists, not that it is the intended
  target.
- Preserve established heading URLs when the section still represents the
  same concept. Use the global `AnchorAlias` component for a legacy or
  cross-locale slug; a raw `<span id="...">` is not registered with
  Docusaurus's broken-link collector. Place the alias immediately before the
  exact heading it represents, and never move one merely to silence the
  checker.
- Use `AnchorAlias` to preserve fragments that have already been published.
  Do not add an alias for a heading introduced and renamed within the same
  unmerged pull request; that intermediate fragment has no published
  compatibility contract.
- Edit `skills/<name>/SKILL.md`, not generated files under `static/skills/` or
  `static/SKILL.md`. Do not edit `build/`, `.docusaurus/`, or JavaScript
  transpiled from tracked TypeScript. `reference/configuration-options.md` and
  `static/sample-data/` are also generated; run their scripts instead.
- CI runs the SQL blocks of the pages listed in `scripts/check-examples.json`.
  Add new pages with SQL to that file. Mark syntax templates and examples that
  need an external system with `` ```sql no-run ``, rejected statements with
  `expect-error`, and protocol-specific ones with `only=mysql`. Do not use
  `no-run` to hide a failing example. See
  [SQL examples](CONTRIBUTING.md#sql-examples).
- Run `check-examples.mjs` only against an empty, disposable GreptimeDB
  instance: the examples drop databases, tables, and flows.
- When cutting a documentation version, promoting it to a stable release, or
  backporting a feature, review the Nightly upgrade guide against the target
  GreptimeDB release. Move applicable unreleased entries into release-specific
  sections in both Nightly and versioned English/Chinese guides; keep features
  absent from the release out of its guide. Record the first applicable patch
  release for backports. Follow the release review checklist in CONTRIBUTING.md.
- Run `pnpm backport:dry` before `pnpm backport` and inspect the result. The
  script cannot decide whether a change is valid for a released version.

See the detailed guidance in
[`CONTRIBUTING.md`](CONTRIBUTING.md#add-or-update-documentation),
[`Links and anchors`](CONTRIBUTING.md#links-and-anchors), and
[`Variables and generated files`](CONTRIBUTING.md#variables-and-generated-files).

## Writing principles

- Describe GreptimeDB neutrally and concretely, and lead readers to its
  strengths. Start with what it does and how to use it, and support claims with
  runnable examples, query results, published benchmarks, or customer cases.
- Do not write defensively or belittle the product. Leave out blanket
  disclaimers, "results may vary", "test before production", and limitations
  that do not affect the reader's task. State design goals and measured results
  directly.
- State a condition when ignoring it could lose data, expose a service, fail an
  operation, or break a migration. Put it before the step it affects, together
  with the approach that works.
- Label a feature experimental or beta only when the applicable release marks
  it so, and label that feature rather than the whole chapter.
- Write plain, professional engineering prose for the page's readers:
  application developers, SREs, evaluators, or enterprise customers. User
  scenarios may be more vivid. Avoid marketing language and filler.
- Write Chinese pages as natural technical Chinese from the same facts, not as a
  sentence-by-sentence translation.

## Checks before a PR

Always run `git diff --check` and review the complete diff for unintended
versions, languages, generated files, and lockfile changes.

| Change | Required checks |
| --- | --- |
| Documentation text only | Build the affected locale |
| SQL examples | `check-examples.mjs` for the changed pages, in both languages |
| Links, headings, routes, versions, or localization | Both strict link commands |
| Components, plugins, theme, or configuration | `pnpm test`, `pnpm typecheck`, and affected builds |
| Navigation | Build each affected locale and inspect the sidebar |

CI also checks SQL examples, Markdown, spelling, front matter, and the PR title. Build success
does not replace manual review of technical claims and link destinations.
