import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateJourney } from '../../src/loader/journeySchema';
import { serveDist } from '../../src/runner/serve';
import { FIXTURES, fixtureDir } from '../helpers/fixtures';

describe.each(FIXTURES)('fixture %s', (name) => {
  it('is built into its own dist folder', () => {
    expect(existsSync(join(fixtureDir(name), 'dist', 'index.html'))).toBe(true);
  });

  it('serves over HTTP with vite preview and stops cleanly', async () => {
    const served = await serveDist(fixtureDir(name));
    let stopped = false;
    try {
      const res = await fetch(served.url);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('<main id="app">');
      expect(html).toMatch(/<script type="module" crossorigin src="\/assets\/.+\.js">/);
      await served.stop();
      stopped = true;
      await expect(fetch(served.url)).rejects.toThrow();
    } finally {
      if (!stopped) await served.stop();
    }
  });

  it('has one valid journey for an app of the same name', () => {
    const file = join(fixtureDir(name), 'journeys', `${name}.json`);
    const j = JSON.parse(readFileSync(file, 'utf8'));
    expect(validateJourney(j)).toEqual({ valid: true });
    expect(j.app).toBe(name);
  });
});