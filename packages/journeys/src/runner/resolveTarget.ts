import type { SnapItem, TreeSnapshot } from './types';

export type ResolvedTarget =
  | { kind: 'in-tree'; groupId: string; itemId: string; item: SnapItem }
  | { kind: 'outside-tree' }
  | { kind: 'not-found' };

export function normalizeLabel(s: string): string {
  return s.trim().toLowerCase();
}

/**
 * Finds the scan item a select step names. Order: exact stable id, then the
 * local id (the part after `groupId/`), then the label (trimmed, any case).
 * When nothing in the tree matches, `pageHasElement` tells "on the page but
 * outside every group" from "not on the page at all".
 */
export function resolveTarget(
  snapshot: TreeSnapshot,
  query: string,
  pageHasElement: (query: string) => boolean,
): ResolvedTarget {
  const all = snapshot.groups.flatMap((g) => g.items.map((item) => ({ g, item })));
  const hit =
    all.find(({ item }) => item.id === query) ??
    all.find(({ g, item }) => item.id === `${g.id}/${query}`) ??
    all.find(({ item }) => normalizeLabel(item.label) === normalizeLabel(query));
  if (hit) return { kind: 'in-tree', groupId: hit.g.id, itemId: hit.item.id, item: hit.item };
  return pageHasElement(query) ? { kind: 'outside-tree' } : { kind: 'not-found' };
}