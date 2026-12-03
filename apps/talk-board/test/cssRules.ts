import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface CssRule {
  selectors: string[];
  body: string;
  /** Media conditions the rule sits inside, e.g. "(prefers-reduced-motion: reduce)". */
  media: string[];
}

/** Reads a CSS file and returns its rules in source order (comments removed). */
export function readCss(path: string): string {
  return readFileSync(resolve(__dirname, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Flat list of style rules in source order, with the @media conditions around each. */
export function parseRules(css: string, media: string[] = []): CssRule[] {
  const rules: CssRule[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const prelude = css.slice(i, open).trim().replace(/^[^{}]*;/s, '').trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    const inner = css.slice(open + 1, j - 1);
    if (prelude.startsWith('@media')) {
      rules.push(...parseRules(inner, [...media, prelude.slice(6).trim()]));
    } else if (!prelude.startsWith('@')) {
      rules.push({ selectors: prelude.split(',').map((s) => s.trim()), body: inner, media });
    }
    i = j;
  }
  return rules;
}

export function declared(body: string, prop: string): string | undefined {
  const m = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(body);
  return m?.[1].trim();
}

export function px(value: string | undefined): number {
  const m = /^(\d+(?:\.\d+)?)px/.exec(value ?? '');
  if (!m) throw new Error(`not a px value: ${value}`);
  return Number(m[1]);
}

/** Rules that apply when the given media features are on. Dark colour mode is ignored. */
export function applicable(rules: CssRule[], opts: { reducedMotion: boolean }): CssRule[] {
  return rules.filter((r) =>
    r.media.every((m) => {
      if (m.includes('prefers-reduced-motion: reduce')) return opts.reducedMotion;
      return !m.includes('prefers-color-scheme: dark') && !m.includes('max-width');
    }),
  );
}

/** Value of a property for an element matching one of `selectors`, last matching rule wins. */
export function cascade(rules: CssRule[], selectors: string[], prop: string): string | undefined {
  let value: string | undefined;
  for (const r of rules) {
    if (!r.selectors.some((s) => selectors.includes(s))) continue;
    const v = declared(r.body, prop);
    if (v !== undefined) value = v;
  }
  return value;
}
