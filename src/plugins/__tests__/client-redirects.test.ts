import { describe, expect, it } from 'vitest';
import createRedirectPageContent from '@docusaurus/plugin-client-redirects/lib/createRedirectPageContent';

import { fixRedirectScript } from '../client-redirects';

const render: typeof createRedirectPageContent =
  (createRedirectPageContent as any).default ?? createRedirectPageContent;

/** Runs the script of a redirect page and returns the URL it navigates to. */
function navigate(html: string, search = '', hash = ''): string {
  const location = { href: '', search, hash };
  new Function('window', html.match(/<script>([\s\S]*?)<\/script>/)![1])({ location });
  return location.href;
}

describe('fixRedirectScript', () => {
  it('redirects to a path with an ampersand and keeps the HTML attributes escaped', () => {
    const html = fixRedirectScript(render({ toUrl: '/guide/back-up-&-restore/' }));
    expect(navigate(html, '?q=1', '#import')).toBe('/guide/back-up-&-restore/?q=1#import');
    expect(html).toContain('href="/guide/back-up-&amp;-restore/"');
  });

  it('opens the section when the old URL has no fragment', () => {
    const html = fixRedirectScript(render({ toUrl: '/reference/sql/data-types/' }), 'vector-type');
    expect(navigate(html)).toBe('/reference/sql/data-types/#vector-type');
    expect(navigate(html, '', '#inserting-vector-data')).toBe('/reference/sql/data-types/#inserting-vector-data');
  });
});
