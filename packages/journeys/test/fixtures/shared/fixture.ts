// Small helpers for the test pages. Each page builds a scan tree with
// scan-core, starts the engine (it starts paused), then installs the hook.
import { ScanEngine, type ScanTreeSpec } from '@nevertrapped/scan-core';
import { installNeverTrappedHook, type InstallHookOptions } from '@nevertrapped/journeys/page-hook';
import './style.css';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text) e.textContent = text;
  return e;
}

export function button(label: string, scanId: string, onClick?: () => void): HTMLButtonElement {
  const b = el('button', { type: 'button', 'data-scan-id': scanId }, label);
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

export function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const s = el('section', { 'aria-label': title });
  s.append(el('h2', {}, title), ...children);
  return s;
}

export function start(spec: ScanTreeSpec, hook: InstallHookOptions = {}): ScanEngine {
  const engine = new ScanEngine({ scanSpeedMs: 1000 });
  engine.setTree(spec);
  engine.start();
  installNeverTrappedHook(engine, hook);
  return engine;
}