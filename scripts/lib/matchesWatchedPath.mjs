// Pure path-scope helpers. No fs access.

function toSegments(relativePath) {
  if (typeof relativePath !== 'string' || relativePath === '') return null;
  let p = relativePath.replace(/\\/g, '/');
  if (p.startsWith('./')) p = p.slice(2);
  if (p === '') return null;
  return p.split('/');
}

const nonEmpty = (s) => typeof s === 'string' && s !== '';

/** True iff the path is apps/<name>/<something> or packages/<name>/src/<something>. */
export function matchesWatchedPath(relativePath) {
  const seg = toSegments(relativePath);
  if (!seg) return false;
  if (seg[0] === 'apps') {
    return seg.length >= 3 && nonEmpty(seg[1]) && nonEmpty(seg[2]);
  }
  if (seg[0] === 'packages') {
    return seg.length >= 4 && nonEmpty(seg[1]) && seg[2] === 'src' && nonEmpty(seg[3]);
  }
  return false;
}

/** True iff the path is under apps/** or packages/** (any depth). */
export function matchesAgentScopePath(relativePath) {
  const seg = toSegments(relativePath);
  if (!seg) return false;
  return (seg[0] === 'apps' || seg[0] === 'packages') && seg.length >= 2 && nonEmpty(seg[1]);
}
