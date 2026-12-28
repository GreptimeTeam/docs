import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  AGENT_ONBOARDING_RE,
  ASK_AI_RE,
  DOC_CARD_LIST_RE,
  HOME_CARDS_RE,
  UNLINKED_DOCS,
  deriveMdUrlPath,
} from '../llms-txt-generator';

describe('deriveMdUrlPath', () => {
  const outDir = '/tmp/build';

  it('maps a nested index.html to its .md sibling', () => {
    const result = deriveMdUrlPath(
      path.join(outDir, 'user-guide/concepts/architecture/index.html'),
      outDir,
    );
    expect(result.urlPath).toBe('/user-guide/concepts/architecture.md');
    expect(result.absolute).toBe(path.join(outDir, 'user-guide/concepts/architecture.md'));
  });

  it('maps root index.html to /index.md', () => {
    const result = deriveMdUrlPath(path.join(outDir, 'index.html'), outDir);
    expect(result.urlPath).toBe('/index.md');
    expect(result.absolute).toBe(path.join(outDir, 'index.md'));
  });

  it('maps a single-level path correctly', () => {
    const result = deriveMdUrlPath(
      path.join(outDir, 'getting-started/index.html'),
      outDir,
    );
    expect(result.urlPath).toBe('/getting-started.md');
  });

  it('maps deeply nested paths', () => {
    const result = deriveMdUrlPath(
      path.join(outDir, 'user-guide/deployments-administration/wal/remote-wal/configuration/index.html'),
      outDir,
    );
    expect(result.urlPath).toBe('/user-guide/deployments-administration/wal/remote-wal/configuration.md');
  });
});

describe('UNLINKED_DOCS', () => {
  it('drops every GreptimeCloud page', async () => {
    // The upstream plugin owns the glob semantics, so match through it.
    const { readMarkdownFiles } = require('docusaurus-plugin-llms/lib/utils');
    const siteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llms-txt-'));
    try {
      const pages = [
        'index.md',
        'greptimecloud/overview.md',
        'greptimecloud/billing.md',
        'greptimecloud/getting-started/overview.md',
        'greptimecloud/integrations/sdk-libraries/go.md',
        'user-guide/overview.md',
      ];
      for (const page of pages) {
        const file = path.join(siteDir, 'docs', page);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, '# Page\n');
      }

      const files: string[] = await readMarkdownFiles(
        path.join(siteDir, 'docs'), siteDir, UNLINKED_DOCS, 'docs',
      );
      expect(files.map(f => path.relative(path.join(siteDir, 'docs'), f)).sort()).toEqual([
        'index.md',
        'user-guide/overview.md',
      ]);
    } finally {
      fs.rmSync(siteDir, { recursive: true, force: true });
    }
  });
});

describe('MDX tag regexes', () => {
  // The exported regexes carry the /g flag and therefore have a stateful
  // `lastIndex`. Recreate per test so `.test()` calls do not interfere.
  const docCardListRe = () => new RegExp(DOC_CARD_LIST_RE.source, 'g');
  const agentOnboardingRe = () => new RegExp(AGENT_ONBOARDING_RE.source, 'g');

  it.each([
    ['self-closing', '<DocCardList />'],
    ['self-closing no space', '<DocCardList/>'],
    ['with props', '<DocCardList items={links} className="x" />'],
    ['paired', '<DocCardList>\n  inner\n</DocCardList>'],
  ])('DOC_CARD_LIST_RE matches %s form', (_label, input) => {
    expect(docCardListRe().test(input)).toBe(true);
  });

  it.each([
    ['self-closing', '<AgentOnboarding />'],
    ['with props', '<AgentOnboarding label="Hi" url="https://example.com/x.md" />'],
    ['paired', '<AgentOnboarding>kid</AgentOnboarding>'],
  ])('AGENT_ONBOARDING_RE matches %s form', (_label, input) => {
    expect(agentOnboardingRe().test(input)).toBe(true);
  });

  it('regexes do not match similarly-prefixed tags', () => {
    expect(docCardListRe().test('<DocCardListItem />')).toBe(false);
    expect(agentOnboardingRe().test('<AgentOnboardingExtra />')).toBe(false);
  });

  it('ASK_AI_RE removes the widget in both forms', () => {
    const askAiRe = () => new RegExp(ASK_AI_RE.source, 'g');
    expect('a\n\n<AskAI />\n\nb'.replace(askAiRe(), '')).toBe('a\n\n\n\nb');
    expect('<AskAI>x</AskAI>'.replace(askAiRe(), '')).toBe('');
    expect(askAiRe().test('<AskAIPanel />')).toBe(false);
  });

  it('HOME_CARDS_RE strips the wrapper but keeps the list it wraps', () => {
    const input = '<HomeCards>\n\n- [A](a.md) — one\n- [B](b.md) — two\n\n</HomeCards>\n';
    expect(input.replace(new RegExp(HOME_CARDS_RE.source, 'g'), '')).toBe(
      '\n- [A](a.md) — one\n- [B](b.md) — two\n\n',
    );
  });

  it('regexes leave surrounding whitespace untouched on replace', () => {
    const before = 'text\n\n<DocCardList />\n\nmore text';
    expect(before.replace(docCardListRe(), 'LIST')).toBe('text\n\nLIST\n\nmore text');
    const before2 = 'a\n\n<AgentOnboarding />\n\nb';
    expect(before2.replace(agentOnboardingRe(), 'X')).toBe('a\n\nX\n\nb');
  });
});
