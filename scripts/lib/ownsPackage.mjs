// Pure owner-resolution helpers. No fs access.

function toSegments(relativePath) {
  if (typeof relativePath !== 'string' || relativePath === '') return null;
  let p = relativePath.replace(/\\/g, '/');
  if (p.startsWith('./')) p = p.slice(2);
  if (p === '') return null;
  return p.split('/');
}

const nonEmpty = (s) => typeof s === 'string' && s !== '';

/** Returns '<name>' for packages/<name>/src/**, otherwise null. */
export function ownsPackage(relativePath) {
  const seg = toSegments(relativePath);
  if (!seg || seg[0] !== 'packages') return null;
  if (seg.length >= 4 && nonEmpty(seg[1]) && seg[2] === 'src' && nonEmpty(seg[3])) {
    return seg[1];
  }
  return null;
}

/**
 * Returns 'packages/<name>' for packages/<name>/src/** paths,
 * 'apps/<name>' for apps/<name>/** paths, otherwise null.
 */
export function owningWorkspace(relativePath) {
  const pkg = ownsPackage(relativePath);
  if (pkg !== null) return `packages/${pkg}`;
  const seg = toSegments(relativePath);
  if (seg && seg[0] === 'apps' && seg.length >= 3 && nonEmpty(seg[1]) && nonEmpty(seg[2])) {
    return `apps/${seg[1]}`;
  }
  return null;
}
