import { join } from 'node:path';
import type { DirEntry, FileSystem } from '../../src/loader/journeyLoader';

/** In-memory file system. Keys are paths built with `node:path` join. */
export function memoryFs(files: Record<string, string>, dirs: string[] = []): FileSystem {
  const dirSet = new Set<string>();
  const addParents = (p: string) => {
    let cur = p;
    for (;;) {
      const parent = join(cur, '..');
      if (parent === cur) break;
      dirSet.add(parent);
      cur = parent;
    }
  };
  for (const f of Object.keys(files)) addParents(f);
  for (const d of dirs) {
    dirSet.add(join(d));
    addParents(join(d));
  }
  return {
    listDir(path) {
      const p = join(path);
      if (!dirSet.has(p)) return null;
      const out = new Map<string, DirEntry>();
      for (const d of dirSet) if (join(d, '..') === p && d !== p) out.set(d, { name: d.slice(p.length + 1), isDirectory: true });
      for (const f of Object.keys(files)) if (join(f, '..') === p) out.set(f, { name: f.slice(p.length + 1), isDirectory: false });
      return [...out.values()];
    },
    readFile(path) {
      const v = files[join(path)];
      if (v === undefined) throw new Error(`no such file: ${path}`);
      return v;
    },
  };
}