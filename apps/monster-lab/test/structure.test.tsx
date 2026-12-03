import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { MONSTERS } from '../src/monsters';

// Already covered elsewhere and not repeated here:
//  - app.test.tsx: "Pick a monster first", the disclaimer, five cards, Release with no card, Try another monster
//  - appTimeout.test.tsx: the 60-second "The ghost user stopped. Try again." message

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
  delete window.__neverTrapped;
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function until(check: () => boolean, stepMs = 600, maxSteps = 400) {
  for (let i = 0; i < maxSteps && !check(); i++) await advance(stepMs);
}

const readSrc = (name: string) => readFileSync(resolve(__dirname, '../src', name), 'utf8');

describe('cards (Req 1.1, 1.2)', () => {
  it('shows five cards, each with its own title and description', () => {
    render(<App />);
    const cards = Array.from(document.querySelectorAll('.monster-card'));
    expect(cards).toHaveLength(5);
    expect(MONSTERS).toHaveLength(5);
    cards.forEach((card, i) => {
      expect(card).toHaveTextContent(MONSTERS[i].title);
      expect(card).toHaveTextContent(MONSTERS[i].description);
      expect(MONSTERS[i].title.length).toBeGreaterThan(0);
      expect(MONSTERS[i].description.length).toBeGreaterThan(0);
    });
  });
});

describe('release and ghost run (Req 2.1, 2.3, 3.4, 3.5)', () => {
  it('labels the release action and shows in-progress text and the ghost cursor text', async () => {
    render(<App />);
    expect(screen.getByText('Release the ghost user')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Hidden button'));
    fireEvent.click(screen.getByText('Release the ghost user'));
    expect(screen.getByText('The ghost user is trying the task')).toBeInTheDocument();
    // The labelled dashed box marks the ghost; no separate pill that could overlap its label.
    expect(screen.queryByTestId('ghost-cursor')).toBeNull();
    expect(document.querySelector('[data-scan-highlight][data-ghost-highlight]')).not.toBeNull();
    expect(document.querySelector('[data-ghost-cursor="true"]')).not.toBeNull();
    await until(() => !!screen.queryByText(/USER TRAPPED/));
    expect(document.querySelector('[data-ghost-cursor]')).toBeNull();
    expect(screen.queryByText('The ghost user is trying the task')).toBeNull();
  });

  it('shows the caption "I am thirsty" after the ghost selects "Speak"', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('No monster'));
    const caption = () => document.querySelector('.task-caption')!;
    fireEvent.click(screen.getByText('Release the ghost user'));
    await until(() => !!screen.queryByText(/ESCAPED/));
    expect(caption()).toHaveTextContent('I am thirsty');
  });
});

describe('result flow (Req 6.6, 7.1, 8.4, 8.5)', () => {
  it('moves Lab_Engine focus to "Show the fix" when trapped', async () => {
    render(<App />);
    // Space resumes the paused Lab_Engine, as a switch user would.
    fireEvent.keyDown(document, { key: ' ' });
    fireEvent.keyUp(document, { key: ' ' });
    await advance(300);
    fireEvent.click(screen.getByText('Hidden button'));
    fireEvent.click(screen.getByText('Release the ghost user'));
    await until(() => !!screen.queryByText(/USER TRAPPED/));
    expect(screen.getByText('Show the fix')).toBeInTheDocument();
    expect(window.__neverTrapped!.getFocusId()).toBe('next/show-fix');
  });

  it('offers "Try another monster" after ESCAPED', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('No monster'));
    fireEvent.click(screen.getByText('Release the ghost user'));
    await until(() => !!screen.queryByText(/ESCAPED/));
    expect(screen.getByText('Try another monster')).toBeInTheDocument();
  });

  it('never shows USER TRAPPED for No monster', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('No monster'));
    fireEvent.click(screen.getByText('Release the ghost user'));
    for (let i = 0; i < 60; i++) {
      await advance(600);
      expect(screen.queryByText(/USER TRAPPED/)).toBeNull();
      if (screen.queryByText(/ESCAPED/)) break;
    }
    expect(screen.getByText(/ESCAPED/)).toBeInTheDocument();
    expect(screen.queryByText(/USER TRAPPED/)).toBeNull();
    expect(screen.queryByText('Show the fix')).toBeNull();
  });
});

describe('keyboard and hook (Req 10.4, 10.5, 9.5)', () => {
  it('prevents the page scroll on Space', () => {
    render(<App />);
    // fireEvent returns false when preventDefault was called.
    expect(fireEvent.keyDown(document, { key: ' ' })).toBe(false);
    expect(fireEvent.keyUp(document, { key: ' ' })).toBe(false);
  });

  it('installs the Page_Hook on the Lab_Engine', () => {
    render(<App />);
    const hook = window.__neverTrapped!;
    expect(hook).toBeDefined();
    expect(typeof hook.getFocusId).toBe('function');
  });
});

describe('styling (Req 11.1, 11.2, 11.4, 11.6, 11.8)', () => {
  const themeCss = readSrc('theme.css');
  const cardsCss = readSrc('cards.css');
  const allCss = `${themeCss}\n${cardsCss}`;

  it('uses the dark theme only', () => {
    expect(themeCss).toMatch(/color-scheme:\s*dark/);
    expect(allCss).not.toMatch(/prefers-color-scheme/);
    expect(allCss).not.toMatch(/color-scheme:\s*(light|normal)/);
    const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
    expect(html).toMatch(/name="color-scheme"\s+content="dark"/);
  });

  it('removes animation and transitions under reduced motion', () => {
    for (const css of [themeCss, cardsCss]) {
      const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
      expect(block).toMatch(/animation:\s*none/);
      expect(block).toMatch(/transition:\s*none/);
    }
  });

  // jsdom has no layout, so real overflow cannot be measured. These checks read the CSS source
  // instead. The same rules apply at the Small_Viewport (390 px) and the Large_Viewport (1440 px):
  // horizontal overflow is clipped, boxes shrink to 100%, rows wrap, and no fixed width exceeds 390 px.
  const viewports = [
    { name: 'Small_Viewport', width: 390 },
    { name: 'Large_Viewport', width: 1440 },
  ];
  for (const vp of viewports) {
    it(`has no horizontal scroll at the ${vp.name} (${vp.width} px)`, () => {
      expect(themeCss).toMatch(/html,\s*body,\s*#root\s*\{[^}]*overflow-x:\s*hidden/);
      expect(themeCss).toMatch(/html,\s*body,\s*#root\s*\{[^}]*max-width:\s*100%/);
      expect(themeCss).toMatch(/\.content\s*\{[^}]*overflow-x:\s*hidden/);
      expect(themeCss).toMatch(/\.shell\s*\{[^}]*max-width:\s*100%/);
      expect(themeCss).toMatch(/\.scan-group\s*\{[^}]*flex-wrap:\s*wrap/);
      expect(themeCss).toMatch(/\.scan-item\s*\{[^}]*max-width:\s*100%/);
      expect(cardsCss).toMatch(/\.result-card\s*\{[^}]*max-width:\s*100%/);
      expect(cardsCss).toMatch(/\.report__row\s*\{[^}]*flex-wrap:\s*wrap/);
      expect(allCss).toMatch(/overflow-wrap:\s*anywhere/);

      // No fixed pixel width (width, min-width, flex-basis shorthand excluded) above the narrow viewport.
      const widths = [...allCss.matchAll(/(?<![\w-])(?:min-)?width:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
      for (const w of widths) expect(w).toBeLessThanOrEqual(390);
      const bases = [...allCss.matchAll(/flex:\s*\d+\s+\d+\s+(\d+)px/g)].map((m) => Number(m[1]));
      for (const b of bases) expect(b).toBeLessThanOrEqual(390);
    });
  }
});

