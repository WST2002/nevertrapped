/**
 * Read-only scripts run inside the page. They are plain strings on purpose:
 * the TypeScript loader may add helpers to compiled functions that do not
 * exist in the page. None of them clicks, focuses, types or changes the DOM.
 */

const HELPERS = String.raw`
  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    if (typeof el.checkVisibility === 'function') return el.checkVisibility({ checkVisibilityCSS: true });
    const view = el.ownerDocument.defaultView;
    for (let n = el; n; n = n.parentElement) if (view.getComputedStyle(n).display === 'none') return false;
    const v = view.getComputedStyle(el).visibility;
    return v !== 'hidden' && v !== 'collapse';
  };
  const isDisabled = (el) => {
    if (!el) return false;
    if (el.disabled === true) return true;
    if (el.getAttribute('aria-disabled') === 'true') return true;
    if (el.closest('[inert]')) return true;
    const fs = el.closest('fieldset[disabled]');
    return !!fs;
  };
  const labelOf = (el) => ((el && (el.getAttribute('aria-label') || el.textContent)) || '').trim();
`;

/** Returns an EngineView, or null when the page hook is missing. */
export const READ_VIEW_JS = String.raw`(() => {
  ${HELPERS}
  const h = window.__neverTrapped;
  if (!h) return null;
  const tree = h.getTree();
  const snap = tree
    ? {
        screenId: tree.screenId,
        isHome: tree.isHome,
        isDialogOpen: typeof h.isDialogOpen === 'function' ? !!h.isDialogOpen() : false,
        groups: tree.groups.map((g) => ({
          id: g.id,
          items: g.items.map((i) => ({
            id: i.id,
            kind: i.kind,
            label: i.kind === 'back' ? 'Back' : i.kind === 'pause' ? 'Pause' : labelOf(i.element),
            hidden: i.element ? !isVisible(i.element) : false,
            disabled: i.element ? isDisabled(i.element) : false,
          })),
        })),
      }
    : null;
  const events = h.getEvents();
  const last = events.length ? events[events.length - 1] : null;
  let dwell = null;
  for (let k = events.length - 1; k >= 0; k--) {
    const t = events[k].type;
    if (t === 'highlight' || t === 'resume' || t === 'enter' || t === 'back') { dwell = events[k]; break; }
  }
  const groupIds = new Set(tree ? tree.groups.map((g) => g.id) : []);
  const itemIds = new Set(tree ? tree.groups.flatMap((g) => g.items.map((i) => i.id)) : []);
  let lastGroup, lastItem;
  for (let k = events.length - 1; k >= 0 && (lastGroup === undefined || lastItem === undefined); k--) {
    const e = events[k];
    if (e.type !== 'highlight') continue;
    const isGroup = groupIds.has(e.targetId) || (!itemIds.has(e.targetId) && e.targetId.indexOf('/') < 0);
    if (isGroup) { if (lastGroup === undefined) lastGroup = e.targetId; }
    else if (lastItem === undefined) lastItem = e.targetId;
  }
  const cfg = h.getConfig();
  const view = {
    tree: snap,
    state: h.getState(),
    focusId: h.getFocusId(),
    lastSeq: last ? last.seq : -1,
    dwellAgeMs: dwell ? performance.now() - dwell.t : null,
    scanSpeedMs: cfg.scanSpeedMs,
    debounceMs: cfg.debounceMs,
  };
  if (lastGroup !== undefined) view.lastHighlightedGroupId = lastGroup;
  if (lastItem !== undefined) view.lastHighlightedItemId = lastItem;
  return view;
})()`;

/**
 * The first visible modal dialog on the page, as `{ name }`, or null. A modal
 * dialog is `[role="dialog"][aria-modal="true"]`, `[role="alertdialog"]` or
 * `dialog[open]`. The name is its aria-label, else the text of the elements
 * in aria-labelledby, else its first heading, else empty.
 */
export const MODAL_DIALOG_JS = String.raw`(() => {
  ${HELPERS}
  const textOf = (el) => ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  const nameOf = (d) => {
    const label = (d.getAttribute('aria-label') || '').trim();
    if (label) return label;
    const ids = (d.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const byIds = ids.map((id) => textOf(document.getElementById(id))).filter(Boolean).join(' ');
    if (byIds) return byIds;
    return textOf(d.querySelector('h1, h2, h3, h4, h5, h6'));
  };
  for (const d of document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"], dialog[open]')) {
    if (isVisible(d)) return { name: nameOf(d) };
  }
  return null;
})()`;

export const HAS_HOOK_JS = `(() => !!window.__neverTrapped)()`;

export function setScanSpeedJs(ms: number): string {
  return `(() => { window.__neverTrapped.setScanSpeed(${Number(ms)}); return window.__neverTrapped.getConfig().scanSpeedMs; })()`;
}

/** Events with seq greater than `seq`. */
export function eventsSinceJs(seq: number): string {
  return `(() => { const h = window.__neverTrapped; return h ? h.getEvents().filter((e) => e.seq > ${Number(seq)}) : []; })()`;
}

/** Looks for a control by data-scan-id, id, or visible name. Returns a PageLookup. */
export function findOnPageJs(query: string): string {
  return String.raw`(() => {
    ${HELPERS}
    const q = ${JSON.stringify(query)};
    const norm = (s) => (s || '').trim().toLowerCase();
    let el = null;
    for (const c of document.querySelectorAll('[data-scan-id]')) if (c.getAttribute('data-scan-id') === q) { el = c; break; }
    if (!el) el = document.getElementById(q);
    if (!el) {
      const cands = document.querySelectorAll('button, a[href], [role="button"], input[type="button"], input[type="submit"], [data-scan-id]');
      for (const c of cands) if (norm(labelOf(c)) === norm(q)) { el = c; break; }
    }
    if (!el) return { exists: false };
    return { exists: true, state: { hidden: !isVisible(el), disabled: isDisabled(el) } };
  })()`;
}

/** Returns a PageState. */
export const PAGE_STATE_JS = String.raw`(() => {
  ${HELPERS}
  const h = window.__neverTrapped;
  const body = document.body;
  const text = body ? (typeof body.innerText === 'string' ? body.innerText : body.textContent || '') : '';
  const ids = {};
  for (const el of document.querySelectorAll('[data-testid]')) if (isVisible(el)) ids[el.getAttribute('data-testid')] = true;
  const spoken = h && typeof h.getLastSpoken === 'function' ? h.getLastSpoken() : null;
  return { visibleText: [text], visibleTestIds: ids, lastSpoken: typeof spoken === 'string' ? spoken : null };
})()`;