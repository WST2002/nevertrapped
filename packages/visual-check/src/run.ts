/**
 * Visual check: builds each app, serves its dist, walks one full scan cycle at
 * a phone and a desktop size, and checks every highlighted step.
 *
 * Usage: tsx src/run.ts [--app talk-board|family-phone] [--viewport mobile|desktop]
 *                       [--scheme light|dark] [--skip-build]
 * Exit code: 0 all checks passed, 1 a check failed or the server could not start.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { serveDist, type Served } from '@nevertrapped/journeys/serve';
import { contrastRatio } from '@nevertrapped/ui-theme/contrast';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const OUT_DIR = join(ROOT, '.visual-check');

const APPS = ['talk-board', 'family-phone'] as const;
const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
} as const;
const SCHEMES = ['light', 'dark'] as const;
const OVERFLOW_WIDTHS = [360, 390, 1440] as const;

const MIN_CONTRAST = 7;
const SCAN_SPEED_MS = 800;
/** Wait after each highlight so scrolling and transitions finish before measuring. */
const SETTLE_MS = 450;
/** No new highlight for this long means the scan stalled. */
const STALL_MS = 6000;
const WALK_BUDGET_MS = 5 * 60 * 1000;
const BUILD_TIMEOUT_MS = 120_000;
const TOLERANCE_PX = 0.5;

type AppName = (typeof APPS)[number];
type ViewportName = keyof typeof VIEWPORTS;
type Scheme = (typeof SCHEMES)[number];

interface Options {
  apps: AppName[];
  viewports: ViewportName[];
  schemes: Scheme[];
  skipBuild: boolean;
}

interface Measure {
  found: boolean;
  kind: 'group' | 'item';
  itemKind?: string;
  label: string;
  rect: { top: number; left: number; right: number; bottom: number };
  viewport: { width: number; height: number };
  bar: { top: number; left: number; right: number; bottom: number } | null;
  fg: string | null;
  bg: string | null;
}

interface Ratio {
  app: string;
  viewport: string;
  scheme: string;
  step: number;
  targetId: string;
  kind: string;
  label: string;
  ratio: number | null;
  fg: string | null;
  bg: string | null;
}

const failures: string[] = [];
const ratios: Ratio[] = [];

function fail(msg: string): void {
  failures.push(msg);
  process.stderr.write(`FAIL: ${msg}\n`);
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { apps: [...APPS], viewports: Object.keys(VIEWPORTS) as ViewportName[], schemes: [...SCHEMES], skipBuild: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i] ?? '';
    if (a === '--app') {
      const v = next();
      if (!(APPS as readonly string[]).includes(v)) throw new Error(`Unknown app "${v}". Use one of: ${APPS.join(', ')}.`);
      opts.apps = [v as AppName];
    } else if (a === '--viewport') {
      const v = next();
      if (!(v in VIEWPORTS)) throw new Error(`Unknown viewport "${v}". Use mobile or desktop.`);
      opts.viewports = [v as ViewportName];
    } else if (a === '--scheme') {
      const v = next();
      if (!(SCHEMES as readonly string[]).includes(v)) throw new Error(`Unknown scheme "${v}". Use light or dark.`);
      opts.schemes = [v as Scheme];
    } else if (a === '--skip-build') {
      opts.skipBuild = true;
    } else {
      throw new Error(`Unknown option "${a}".`);
    }
  }
  return opts;
}

function buildApp(app: AppName): string | null {
  const r = spawnSync('npm', ['run', 'build'], {
    cwd: join(ROOT, 'apps', app),
    shell: process.platform === 'win32',
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
  });
  if (r.error) return `The build of ${app} could not run: ${r.error.message}`;
  if (r.status !== 0) return `The build of ${app} failed (exit ${r.status}).\n${r.stdout ?? ''}${r.stderr ?? ''}`;
  return null;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Page script: reads the highlighted target. A plain string on purpose (no loader helpers). */
function measureJs(targetId: string): string {
  return String.raw`(() => {
    const h = window.__neverTrapped;
    const tree = h && h.getTree();
    if (!tree) return { found: false };
    const id = ${JSON.stringify(targetId)};
    let kind = 'item', el = null, itemKind, groupEl = null;
    for (const g of tree.groups) {
      if (g.id === id) { kind = 'group'; el = g.element; groupEl = g.element; break; }
      const it = g.items.find((i) => i.id === id);
      if (it) { itemKind = it.kind; el = it.element; groupEl = g.element; break; }
    }
    const box = el || groupEl;
    if (!box) return { found: false };
    const r = box.getBoundingClientRect();
    const bar = document.querySelector('[data-testid="switch-area"][data-variant="bar"]');
    const br = bar ? bar.getBoundingClientRect() : null;
    const rgba = (s) => {
      const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s.trim());
      if (!m) return null;
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return [+m[1], +m[2], +m[3], a];
    };
    // Composite the background layers from the element up to the page, onto white.
    const layers = [];
    for (let n = box; n; n = n.parentElement) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let base = [255, 255, 255];
    for (let k = layers.length - 1; k >= 0; k--) {
      const c = layers[k];
      base = [0, 1, 2].map((i) => c[i] * c[3] + base[i] * (1 - c[3]));
    }
    const fgc = rgba(getComputedStyle(box).color);
    const fg = fgc ? 'rgb(' + fgc[0] + ', ' + fgc[1] + ', ' + fgc[2] + ')' : null;
    const bg = 'rgb(' + base.map((v) => Math.round(v)).join(', ') + ')';
    const label = ((box.getAttribute('aria-label') || box.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 60);
    const box2 = (q) => ({ top: q.top, left: q.left, right: q.right, bottom: q.bottom });
    return {
      found: true, kind, itemKind, label, rect: box2(r),
      viewport: { width: document.documentElement.clientWidth, height: window.innerHeight },
      bar: br ? box2(br) : null, fg, bg,
      hasElement: !!el,
    };
  })()`;
}

const READ_JS = String.raw`(() => {
  const h = window.__neverTrapped;
  if (!h) return null;
  const tree = h.getTree();
  const ev = h.getEvents().filter((e) => e.type === 'highlight').map((e) => ({ seq: e.seq, targetId: e.targetId }));
  return {
    screenId: tree ? tree.screenId : null,
    groups: tree ? tree.groups.map((g) => ({ id: g.id, items: g.items.map((i) => ({ id: i.id, kind: i.kind })) })) : [],
    highlights: ev,
  };
})()`;

interface View {
  screenId: string | null;
  groups: { id: string; items: { id: string; kind: string }[] }[];
  highlights: { seq: number; targetId: string }[];
}

const read = (page: Page) => page.evaluate(READ_JS) as Promise<View | null>;

async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, ms: number, every = 50): Promise<T | null> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(every);
  }
}

async function openApp(browser: Browser, url: string, viewport: { width: number; height: number }, scheme: Scheme): Promise<Page> {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(url);
  const ok = await waitFor(async () => page.evaluate(`!!window.__neverTrapped`), 10_000);
  if (!ok) throw new Error('The page hook window.__neverTrapped was not found within 10 seconds of loading.');
  return page;
}

async function goHome(page: Page): Promise<void> {
  await page.keyboard.press(' ');
  const home = await waitFor(async () => (await read(page))?.screenId === 'home', 8000);
  if (!home) throw new Error('Pressing the switch key on Start did not reach Home within 8 seconds.');
}

const hasHorizontalScroll = (page: Page) =>
  page.evaluate(
    `(() => { const d = document.documentElement; return Math.max(d.scrollWidth, document.body.scrollWidth) > d.clientWidth + 1; })()`,
  ) as Promise<boolean>;

async function checkOverflow(browser: Browser, url: string, app: AppName, shots: string): Promise<void> {
  for (const width of OVERFLOW_WIDTHS) {
    const height = width >= 1000 ? 900 : 844;
    const page = await openApp(browser, url, { width, height }, 'light');
    try {
      if (await hasHorizontalScroll(page)) fail(`${app}: Start scrolls sideways at ${width} wide.`);
      await page.screenshot({ path: join(shots, `${app}-overflow-${width}-start.png`) });
      await goHome(page);
      await sleep(300);
      if (await hasHorizontalScroll(page)) fail(`${app}: Home scrolls sideways at ${width} wide.`);
      await page.screenshot({ path: join(shots, `${app}-overflow-${width}-home.png`) });
      process.stdout.write(`  ${app} ${width}px: checked Start and Home for sideways scroll\n`);
    } finally {
      await page.context().close();
    }
  }
}

function checkStep(label: string, m: Measure, step: number, ctx: Omit<Ratio, 'step' | 'targetId' | 'kind' | 'label' | 'ratio' | 'fg' | 'bg'>, targetId: string): void {
  const where = `${ctx.app} ${ctx.viewport} ${ctx.scheme} step ${step} (${m.kind} "${m.label}")`;
  const r = m.rect;
  const v = m.viewport;
  if (r.top < -TOLERANCE_PX || r.left < -TOLERANCE_PX || r.bottom > v.height + TOLERANCE_PX || r.right > v.width + TOLERANCE_PX) {
    fail(`${where}: the highlighted box is not fully inside the viewport (${JSON.stringify(r)} in ${v.width}x${v.height}).`);
  }
  if (m.bar) {
    const overlapY = r.bottom > m.bar.top + TOLERANCE_PX && r.top < m.bar.bottom - TOLERANCE_PX;
    const overlapX = r.right > m.bar.left + TOLERANCE_PX && r.left < m.bar.right - TOLERANCE_PX;
    if (overlapY && overlapX) fail(`${where}: the highlighted box overlaps the switch bar.`);
  }
  let ratio: number | null = null;
  if (m.fg && m.bg) {
    ratio = contrastRatio(m.fg, m.bg);
    if (ratio < MIN_CONTRAST) fail(`${where}: contrast ${ratio.toFixed(2)}:1 is below ${MIN_CONTRAST}:1 (text ${m.fg} on ${m.bg}).`);
  } else {
    fail(`${where}: could not read the text or fill colour (text ${m.fg}, fill ${m.bg}).`);
  }
  ratios.push({ ...ctx, step, targetId, kind: m.kind === 'item' ? (m.itemKind ?? 'item') : 'group', label: m.label, ratio, fg: m.fg, bg: m.bg });
  void label;
}

async function walkScanCycle(browser: Browser, url: string, app: AppName, vpName: ViewportName, scheme: Scheme, shots: string): Promise<void> {
  const tag = `${app}-${vpName}-${scheme}`;
  const dir = join(shots, tag);
  mkdirSync(dir, { recursive: true });
  const ctx = { app, viewport: `${vpName} ${VIEWPORTS[vpName].width}x${VIEWPORTS[vpName].height}`, scheme };
  const page = await openApp(browser, url, VIEWPORTS[vpName], scheme);
  try {
    await page.evaluate(`window.__neverTrapped.setScanSpeed(${SCAN_SPEED_MS})`);
    await goHome(page);

    const entered = new Set<string>();
    const seenItems = new Map<string, Set<string>>();
    let lastSeq = -1;
    let step = 0;
    let inGroup: string | null = null;
    let done = false;
    let lastProgress = Date.now();
    const started = Date.now();

    // Skip highlights that happened before the walk began.
    const first = await read(page);
    if (first && first.highlights.length) lastSeq = first.highlights[first.highlights.length - 1]!.seq;

    while (!done) {
      if (Date.now() - started > WALK_BUDGET_MS) {
        fail(`${tag}: the scan cycle did not finish within ${WALK_BUDGET_MS / 1000} seconds.`);
        return;
      }
      if (Date.now() - lastProgress > STALL_MS) {
        fail(`${tag}: no highlight moved for ${STALL_MS / 1000} seconds after step ${step}.`);
        return;
      }
      const view = await read(page);
      if (!view) throw new Error('The page hook went away.');
      const fresh = view.highlights.filter((e) => e.seq > lastSeq);
      if (fresh.length === 0) {
        await sleep(40);
        continue;
      }
      // Only the newest highlight is on screen; earlier ones already passed.
      const ev = fresh[fresh.length - 1]!;
      lastSeq = ev.seq;
      lastProgress = Date.now();
      await sleep(SETTLE_MS);

      const m = (await page.evaluate(measureJs(ev.targetId))) as Measure;
      if (!m.found) {
        fail(`${tag}: step ${step + 1}: could not find the highlighted target "${ev.targetId}".`);
        step++;
        continue;
      }
      step++;
      checkStep(tag, m, step, ctx, ev.targetId);
      await page.screenshot({ path: join(dir, `${String(step).padStart(3, '0')}-${m.kind}-${ev.targetId.replace(/[^\w-]+/g, '_')}.png`) });

      if (m.kind === 'group') {
        inGroup = null;
        if (!entered.has(ev.targetId)) {
          entered.add(ev.targetId);
          inGroup = ev.targetId;
          seenItems.set(ev.targetId, new Set());
          await page.keyboard.press(' ');
        }
      } else {
        const g = view.groups.find((gr) => gr.items.some((i) => i.id === ev.targetId));
        if (g && inGroup === g.id) {
          const seen = seenItems.get(g.id)!;
          seen.add(ev.targetId);
          const others = g.items.filter((i) => i.kind !== 'back' && i.kind !== 'pause');
          if (m.itemKind === 'back' && others.every((i) => seen.has(i.id))) {
            await page.keyboard.press(' ');
            inGroup = null;
            if (view.groups.every((gr) => entered.has(gr.id))) done = true;
          }
        }
      }
    }
    process.stdout.write(`  ${tag}: ${step} steps checked\n`);
  } finally {
    await page.context().close();
  }
}

function summarise(): void {
  const lines: string[] = ['', 'Measured contrast (text on fill), lowest per app, view and kind:'];
  const groups = new Map<string, Ratio[]>();
  for (const r of ratios) {
    const key = `${r.app} | ${r.viewport} | ${r.scheme} | ${r.kind === 'group' ? 'group' : 'item'}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const [key, rs] of groups) {
    const vals = rs.map((r) => r.ratio).filter((v): v is number => v !== null);
    if (vals.length) lines.push(`  ${key}: min ${Math.min(...vals).toFixed(2)}:1, max ${Math.max(...vals).toFixed(2)}:1 over ${vals.length} steps`);
  }
  process.stdout.write(lines.join('\n') + '\n');
}

async function main(): Promise<number> {
  const opts = parseArgs(process.argv.slice(2));
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  let browser: Browser | null = null;
  const servers: Served[] = [];
  try {
    for (const app of opts.apps) {
      const appDir = join(ROOT, 'apps', app);
      if (!opts.skipBuild) {
        process.stdout.write(`Building ${app}...\n`);
        const err = buildApp(app);
        if (err) {
          process.stderr.write(`${err}\n`);
          return 1;
        }
      }
      if (!existsSync(join(appDir, 'dist'))) {
        process.stderr.write(`The server could not start: there is no folder ${join(appDir, 'dist')}. Build the app first.\n`);
        return 1;
      }
    }

    const urls = new Map<AppName, string>();
    for (const app of opts.apps) {
      try {
        const s = await serveDist(join(ROOT, 'apps', app));
        servers.push(s);
        urls.set(app, s.url);
      } catch (err) {
        process.stderr.write(`The preview server for ${app} could not start: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
      }
    }

    browser = await chromium.launch({ headless: true });
    for (const app of opts.apps) {
      const url = urls.get(app)!;
      process.stdout.write(`Checking ${app} at ${url}\n`);
      await checkOverflow(browser, url, app, OUT_DIR);
      for (const vp of opts.viewports) {
        for (const scheme of opts.schemes) {
          await walkScanCycle(browser, url, app, vp, scheme, OUT_DIR);
        }
      }
    }
  } catch (err) {
    process.stderr.write(`The visual check stopped with an error: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  } finally {
    await browser?.close().catch(() => {});
    for (const s of servers) await s.stop().catch(() => {});
  }

  writeFileSync(join(OUT_DIR, 'report.json'), JSON.stringify({ failures, ratios }, null, 2));
  summarise();
  if (failures.length) {
    process.stderr.write(`\n${failures.length} check(s) failed. Screenshots and report.json are in ${OUT_DIR}\n`);
    return 1;
  }
  process.stdout.write(`\nAll visual checks passed. Screenshots and report.json are in ${OUT_DIR}\n`);
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    process.stderr.write(`The visual check stopped with an error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  },
);
