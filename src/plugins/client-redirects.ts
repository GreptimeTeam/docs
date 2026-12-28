/**
 * Wraps @docusaurus/plugin-client-redirects to correct the script in the redirect pages.
 *
 * The upstream template writes the HTML-escaped target into a JavaScript string, where the
 * browser does not decode it: a path with `&` redirects to a literal `&amp;` and returns 404.
 * The template also cannot send a page that became a section to that section's heading.
 */
import * as fs from 'fs';
import * as path from 'path';
import clientRedirects, { validateOptions } from '@docusaurus/plugin-client-redirects';
import type { LoadContext, Plugin } from '@docusaurus/types';

const SCRIPT_TARGET = /(window\.location\.href = ')([^']*)(')/;
const HASH = ' + window.location.hash';

export function fixRedirectScript(html: string, defaultHash?: string): string {
  const fixed = html.replace(SCRIPT_TARGET, (_, before, url, after) => before + url.replace(/&amp;/g, '&') + after);
  return defaultHash ? fixed.replace(HASH, ` + (window.location.hash || '#${defaultHash}')`) : fixed;
}

type Options = Parameters<typeof clientRedirects>[1];

/** Pages that became a section: the end of the old path and the ID of the section. */
const SECTIONS: [string, string][] = [['/user-guide/vectors/vector-type/', 'vector-type']];

export default function clientRedirectsPlugin(context: LoadContext, options: Options): Plugin<void> {
  const plugin = clientRedirects(context, options) as Plugin<void>;
  return {
    ...plugin,
    async postBuild(props) {
      await plugin.postBuild?.(props);
      for (const route of props.routesPaths) {
        for (const from of [options.createRedirects?.(route) ?? []].flat()) {
          const section = SECTIONS.find(([suffix]) => from.endsWith(suffix))?.[1];
          if (!route.includes('&') && !section) continue;
          const file = path.join(props.outDir, from, 'index.html');
          fs.writeFileSync(file, fixRedirectScript(fs.readFileSync(file, 'utf-8'), section));
        }
      }
    },
  };
}

export { validateOptions };
