import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function readIndex(app: string): string {
  return readFileSync(resolve(__dirname, '../../', app, 'index.html'), 'utf8');
}

function iconHref(html: string): string | null {
  const m = html.match(/<link[^>]*rel="icon"[^>]*href="([^"]*)"/s);
  return m ? m[1] : null;
}

describe('index.html titles and favicons', () => {
  it('titles name each app', () => {
    expect(readIndex('talk-board')).toMatch(/<title>[^<]*Talk Board[^<]*<\/title>/);
    expect(readIndex('family-phone')).toMatch(/<title>[^<]*Family Phone[^<]*<\/title>/);
  });

  it('each app has an inline SVG favicon and the two differ', () => {
    const a = iconHref(readIndex('talk-board'));
    const b = iconHref(readIndex('family-phone'));
    expect(a).toMatch(/^data:image\/svg\+xml,/);
    expect(b).toMatch(/^data:image\/svg\+xml,/);
    expect(a).not.toEqual(b);
  });

  it('no icon link points to another host', () => {
    for (const app of ['talk-board', 'family-phone']) {
      const links = readIndex(app).match(/<link[^>]*>/gs) ?? [];
      for (const link of links) {
        if (!/rel="[^"]*icon/.test(link)) continue;
        const href = /href="([^"]*)"/.exec(link)?.[1] ?? '';
        expect(href).not.toMatch(/^(https?:)?\/\//);
      }
    }
  });
});
