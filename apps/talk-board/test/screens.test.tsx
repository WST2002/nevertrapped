import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { PHRASE_GROUPS, tileLabel } from '../src/data/phrases';
import { CHOOSE_PHRASE_FIRST, SENTENCE_PLACEHOLDER } from '../src/data/text';
import {
  advance,
  goHome,
  pressKey,
  pressOn,
  probeEngine,
  scanTo,
  selectByScanning,
  stubLayout,
  switchAreaPercent,
  tapSwitchArea,
  useScanTimers,
  type EngineProbe,
} from './helpers';

let probe: EngineProbe;
let restoreLayout: () => void;

beforeEach(() => {
  localStorage.clear();
  restoreLayout = stubLayout();
  useScanTimers();
  probe = probeEngine();
});

afterEach(() => {
  cleanup();
  probe.restore();
  restoreLayout();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const sentence = () => screen.getByTestId('sentence');
const caption = () => screen.getByTestId('caption');

/** Renders the app and gets past the Start screen with one key press. */
function renderHome() {
  render(<App />);
  const engine = probe.engine();
  goHome(engine);
  return engine;
}

describe('Start screen', () => {
  it('shows "Press SPACE or tap here to start" and waits, paused, until the first press', () => {
    render(<App />);
    const engine = probe.engine();
    expect(screen.getByTestId('switch-area').textContent).toBe('Press SPACE or tap here to start');
    expect(engine.getState()).toBe('Paused');
    expect(engine.getFocusId()).toBe('start');
    advance(10_000);
    expect(engine.getState()).toBe('Paused');
    expect(engine.getFocusId()).toBe('start');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('shows Home after the first key press, with the highlight on "needs", and selects nothing', () => {
    render(<App />);
    const engine = probe.engine();
    advance(300);
    pressKey();
    expect(screen.getByTestId('sentence')).toBeInTheDocument();
    expect(document.querySelector('[data-screen="home"]')).not.toBeNull();
    expect(engine.getFocusId()).toBe('needs');
    expect(engine.getState()).toBe('ScanningGroups');
    expect(probe.events('activate')).toHaveLength(0);
  });

  it('shows Home after the first tap, with the highlight on "needs"', () => {
    render(<App />);
    const engine = probe.engine();
    tapSwitchArea();
    expect(document.querySelector('[data-screen="home"]')).not.toBeNull();
    expect(engine.getFocusId()).toBe('needs');
    expect(probe.events('activate')).toHaveLength(0);
  });

  it('counts a held key once, however many repeats arrive', () => {
    render(<App />);
    probe.engine();
    fireEvent.keyDown(document, { key: ' ' });
    fireEvent.keyDown(document, { key: ' ', repeat: true });
    fireEvent.keyDown(document, { key: ' ', repeat: true });
    fireEvent.keyDown(document, { key: ' ' });
    expect(probe.press()).toHaveBeenCalledTimes(1);
  });

  it('does not let Space scroll the page', () => {
    render(<App />);
    probe.engine();
    expect(fireEvent.keyDown(document, { key: ' ' })).toBe(false);
    expect(fireEvent.keyUp(document, { key: ' ' })).toBe(false);
  });

  it('Switch_Area: half the screen, not a scan item, and one pointerdown is exactly one press', () => {
    render(<App />);
    const engine = probe.engine();
    const area = screen.getByTestId('switch-area');
    expect(area).toHaveAttribute('data-variant', 'start');
    expect(switchAreaPercent('start')).toBe(50);
    expect(area).not.toHaveAttribute('data-scan-id');
    expect(area).not.toHaveAttribute('tabindex');
    const tree = engine.getTree()!;
    for (const g of tree.groups) {
      expect(g.element?.contains(area)).toBe(false);
      for (const i of g.items) expect(i.element === null || i.element === area || !area.contains(i.element)).toBe(true);
      expect(g.items.some((i) => i.element === area)).toBe(false);
    }
    expect(probe.press()).toHaveBeenCalledTimes(0);
    tapSwitchArea();
    expect(probe.press()).toHaveBeenCalledTimes(1);
  });

  it('a press while paused only resumes: it does not select "Start" itself', () => {
    render(<App />);
    const start = screen.getByRole('button', { name: 'Start' });
    const clicked = vi.fn();
    start.addEventListener('click', clicked);
    advance(300);
    pressKey();
    expect(clicked).not.toHaveBeenCalled();
    expect(probe.events('resume').length).toBeGreaterThanOrEqual(1);
    expect(probe.events('activate')).toHaveLength(0);
  });

  it('the "Start" item also opens Home when it is scanned and selected', () => {
    render(<App />);
    const engine = probe.engine();
    expect(engine.getTree()!.groups[0]!.items.map((i) => i.id)).toContain('start/begin');
    // Resume the start screen's own scanning without leaving it: use the pause item.
    advance(300);
    engine.resume();
    scanTo(engine, 'start');
    advance(300);
    pressKey();
    scanTo(engine, 'start/begin');
    advance(300);
    pressKey();
    expect(document.querySelector('[data-screen="home"]')).not.toBeNull();
    expect(engine.getFocusId()).toBe('needs');
  });
});

describe('Home screen', () => {
  it('shows the actions (Speak, Undo, Clear, Settings) above the four phrase groups in order', () => {
    renderHome();
    const ids = Array.from(document.querySelectorAll<HTMLElement>('[data-scan-group]')).map((g) => g.dataset.scanGroup);
    expect(ids).toEqual(['actions', 'needs', 'feelings', 'people', 'quick-replies']);
    for (const group of PHRASE_GROUPS) {
      const el = document.querySelector<HTMLElement>(`[data-scan-group="${group.id}"]`)!;
      const labels = Array.from(el.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
      expect(labels).toEqual(group.phrases.map(tileLabel));
    }
    const actions = document.querySelector<HTMLElement>('[data-scan-group="actions"]')!;
    expect(Array.from(actions.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      'Speak',
      'Undo',
      'Clear',
      'Settings',
    ]);
  });

  it('scans the groups in the specified order', () => {
    const engine = renderHome();
    const seen: string[] = ['needs'];
    for (let i = 0; i < 4; i++) {
      advance(engine.getConfig().scanSpeedMs);
      seen.push(engine.getFocusId()!);
    }
    expect(seen).toEqual(['needs', 'feelings', 'people', 'quick-replies', 'actions']);
  });

  it('reads "communication aid prototype" in the about line', () => {
    renderHome();
    expect(screen.getByText(/communication aid prototype/i)).toBeInTheDocument();
  });

  it('starts with the placeholder in the sentence bar and an empty caption', () => {
    renderHome();
    expect(sentence()).toHaveTextContent(SENTENCE_PLACEHOLDER);
    expect(caption()).toHaveTextContent('');
  });

  it('builds the sentence in the order the phrases were chosen', () => {
    const engine = renderHome();
    selectByScanning(engine, 'needs', 'i-am-thirsty');
    expect(sentence()).toHaveTextContent('I am thirsty');
    selectByScanning(engine, 'feelings', 'tired');
    selectByScanning(engine, 'people', 'nurse');
    expect(sentence()).toHaveTextContent('I am thirsty tired nurse');
  });

  it('puts the highlight back on the first group right after a phrase is chosen', () => {
    const engine = renderHome();
    pressOn(engine, 'feelings');
    pressOn(engine, 'feelings/happy');
    expect(sentence()).toHaveTextContent('happy');
    expect(engine.getFocusId()).toBe('needs');
    expect(engine.getState()).toBe('ScanningGroups');
  });

  it('Clear empties the sentence and the caption, shows the placeholder and puts the highlight on "needs"', () => {
    const engine = renderHome();
    selectByScanning(engine, 'needs', 'i-am-thirsty');
    selectByScanning(engine, 'actions', 'speak');
    expect(caption()).toHaveTextContent('I am thirsty');
    pressOn(engine, 'actions');
    pressOn(engine, 'actions/clear');
    expect(sentence()).toHaveTextContent(SENTENCE_PLACEHOLDER);
    expect(caption()).toHaveTextContent('');
    expect(engine.getFocusId()).toBe('needs');
    expect(engine.getState()).toBe('ScanningGroups');
  });

  it('keeps Speak visible and selectable while the sentence is empty', () => {
    const engine = renderHome();
    expect(screen.getByRole('button', { name: 'Speak' })).toBeVisible();
    expect(engine.getTree()!.groups.find((g) => g.id === 'actions')!.items.map((i) => i.id)).toContain(
      'actions/speak',
    );
    selectByScanning(engine, 'actions', 'speak');
    expect(probe.events('activate').map((e) => e.targetId)).toEqual(['actions/speak']);
    expect(caption()).toHaveTextContent(CHOOSE_PHRASE_FIRST);
    expect(sentence()).toHaveTextContent(SENTENCE_PLACEHOLDER);
  });

  describe('Switch_Area', () => {
    it('is a bottom bar of at least 20 percent, outside the scan tree, with no data-scan-id', () => {
      const engine = renderHome();
      const area = screen.getByTestId('switch-area');
      expect(area).toHaveAttribute('data-variant', 'bar');
      expect(area.textContent).toBe('Tap here or press SPACE');
      expect(area).not.toHaveAttribute('data-scan-id');
      expect(area).not.toHaveAttribute('tabindex');
      expect(switchAreaPercent('bar')).toBeGreaterThanOrEqual(20);
      const shell = document.querySelector('.shell')!;
      expect(shell.lastElementChild).toBe(area);
      expect(area.closest('main')).toBeNull();
      for (const g of engine.getTree()!.groups) {
        expect(g.element?.contains(area)).toBe(false);
        expect(g.items.some((i) => i.element === area)).toBe(false);
      }
    });

    it('one pointerdown is exactly one press, and acts like a Space key press', () => {
      // With a key press.
      const keyEngine = renderHome();
      const before = probe.press().mock.calls.length;
      advance(300);
      pressKey();
      expect(probe.press().mock.calls.length - before).toBe(1);
      const keyEvents = keyEngine.getEvents().slice(-2).map((e) => [e.type, e.targetId]);
      cleanup();
      probe.restore();

      // With a tap.
      probe = probeEngine();
      render(<App />);
      const tapEngine = probe.engine();
      goHome(tapEngine);
      const tapBefore = probe.press().mock.calls.length;
      advance(300);
      screen.getByTestId('switch-area');
      fireEvent.pointerDown(screen.getByTestId('switch-area'));
      fireEvent.click(screen.getByTestId('switch-area'));
      expect(probe.press().mock.calls.length - tapBefore).toBe(1);
      const tapEvents = tapEngine.getEvents().slice(-2).map((e) => [e.type, e.targetId]);
      expect(tapEvents).toEqual(keyEvents);
      expect(tapEvents).toEqual([
        ['enter', 'needs'],
        ['highlight', 'needs/i-am-thirsty'],
      ]);
    });
  });

  describe('first press after a pause', () => {
    it('only resumes: it selects nothing and scanning restarts where it stopped', () => {
      const engine = renderHome();
      // The engine's own Pause item sits in the first group.
      pressOn(engine, 'needs');
      pressOn(engine, 'needs/__pause');
      expect(engine.getState()).toBe('Paused');
      expect(engine.getFocusId()).toBe('needs/__pause');
      const resumed = probe.events('resume').length;
      advance(5000);
      expect(engine.getFocusId()).toBe('needs/__pause');

      advance(300);
      tapSwitchArea();
      expect(probe.events('resume')).toHaveLength(resumed + 1);
      expect(probe.events('activate')).toHaveLength(0);
      expect(engine.getState()).toBe('ScanningItems');
      expect(engine.getFocusId()).toBe('needs/i-am-thirsty');
      expect(sentence()).toHaveTextContent(SENTENCE_PLACEHOLDER);
    });
  });

  describe('Undo', () => {
    it('removes only the last phrase', () => {
      const engine = renderHome();
      selectByScanning(engine, 'needs', 'i-am-thirsty');
      selectByScanning(engine, 'feelings', 'tired');
      selectByScanning(engine, 'actions', 'undo');
      expect(sentence()).toHaveTextContent('I am thirsty');
      expect(sentence()).not.toHaveTextContent('tired');
    });

    it('walks back to the placeholder when repeated', () => {
      const engine = renderHome();
      selectByScanning(engine, 'needs', 'i-am-thirsty');
      selectByScanning(engine, 'feelings', 'tired');
      selectByScanning(engine, 'people', 'nurse');
      const steps = ['I am thirsty tired', 'I am thirsty', SENTENCE_PLACEHOLDER];
      for (const expected of steps) {
        selectByScanning(engine, 'actions', 'undo');
        expect(sentence().textContent).toBe(expected);
      }
    });

    it('on an empty sentence changes nothing: no error, same caption, tree untouched', () => {
      const engine = renderHome();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      // Speak, then undo the only phrase: the sentence is empty and the caption still holds the spoken words.
      selectByScanning(engine, 'needs', 'i-am-thirsty');
      selectByScanning(engine, 'actions', 'speak');
      selectByScanning(engine, 'actions', 'undo');
      const captionBefore = caption().textContent;
      expect(captionBefore).toContain('I am thirsty');
      const setTree = vi.spyOn(engine, 'setTree');

      selectByScanning(engine, 'actions', 'undo');
      selectByScanning(engine, 'actions', 'undo');

      expect(sentence()).toHaveTextContent(SENTENCE_PLACEHOLDER);
      expect(caption().textContent).toBe(captionBefore);
      expect(setTree).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    });

    it('leaves the caption alone when it removes a phrase', () => {
      const engine = renderHome();
      selectByScanning(engine, 'needs', 'i-am-thirsty');
      selectByScanning(engine, 'feelings', 'tired');
      selectByScanning(engine, 'actions', 'speak');
      expect(caption()).toHaveTextContent('I am thirsty tired');
      selectByScanning(engine, 'actions', 'undo');
      expect(sentence().textContent).toBe('I am thirsty');
      expect(caption()).toHaveTextContent('I am thirsty tired');
    });

    it('stays visible and selectable while the sentence is empty, and the highlight returns to the actions group', () => {
      const engine = renderHome();
      expect(sentence()).toHaveTextContent(SENTENCE_PLACEHOLDER);
      expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
      pressOn(engine, 'actions');
      pressOn(engine, 'actions/undo');
      expect(probe.events('activate').map((e) => e.targetId)).toEqual(['actions/undo']);
      advance(engine.getConfig().postSelectDelayMs + 10);
      expect(engine.getFocusId()).toBe('actions');
      expect(engine.getState()).toBe('ScanningGroups');
    });
  });
});
