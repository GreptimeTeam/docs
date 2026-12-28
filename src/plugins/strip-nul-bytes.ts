/**
 * React 18 can pad the server-rendered stream with NUL bytes next to multibyte
 * characters. Browsers turn a NUL inside an attribute into U+FFFD, so a heading
 * ID that contains one no longer matches its URL fragment.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { Plugin } from '@docusaurus/types';

export function stripNulBytes(dir: string): number {
  let changed = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      changed += stripNulBytes(entryPath);
    } else if (entry.name.endsWith('.html')) {
      const html = fs.readFileSync(entryPath, 'utf-8');
      if (html.includes('\0')) {
        fs.writeFileSync(entryPath, html.replaceAll('\0', ''));
        changed += 1;
      }
    }
  }
  return changed;
}

export default function stripNulBytesPlugin(): Plugin {
  return {
    name: 'strip-nul-bytes',

    // postBuild hooks run in parallel. Keep this synchronous so that it cannot
    // interleave with another plugin rewriting the same file.
    async postBuild({ outDir }) {
      const changed = stripNulBytes(outDir);
      console.log(`[strip-nul-bytes] cleaned ${changed} HTML files`);
    },
  };
}
