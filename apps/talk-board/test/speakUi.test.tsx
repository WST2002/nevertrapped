import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { SOUND_NOTE } from '../src/components/Caption';
import { CHOOSE_PHRASE_FIRST } from '../src/data/text';
import { advance, goHome, probeEngine, selectByScanning, stubLayout, useScanTimers, type EngineProbe } from './helpers';

/** A tiny stand-in for the browser's speech API, local to this file. */
class FakeUtterance {
  voice?: unknown;
  constructor(public text: string) {}
}

function voice(lang: string) {
  return { lang, name: lang } as unknown as SpeechSynthesisVoice;
}

function makeSynth(initial: SpeechSynthesisVoice[] = []) {
  const target = new EventTarget();
  const calls: string[] = [];
  const spoken: FakeUtterance[] = [];
  const synth = {
    voices: initial,
    throwOnSpeak: false,
    getVoices() {
      return this.voices;
    },
    cancel: vi.fn(() => {
      calls.push('cancel');
    }),
    speak: vi.fn((u: FakeUtterance) => {
      calls.push('speak');
      if (synth.throwOnSpeak) throw new Error('speech failed');
      spoken.push(u);
    }),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    arrive(voices: SpeechSynthesisVoice[]) {
      synth.voices = voices;
      act(() => {
        target.dispatchEvent(new Event('voiceschanged'));
      });
    },
  };
  return { synth, calls, spoken };
}

let probe: EngineProbe;
let restoreLayout: () => void;

beforeEach(() => {
  localStorage.clear();
  restoreLayout = stubLayout();
  useScanTimers();
  probe = probeEngine();
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
});

afterEach(() => {
  cleanup();
  probe.restore();
  restoreLayout();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const caption = () => screen.getByTestId('caption');
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const hook = () => window.__neverTrapped!;

/** Renders the app with the given speech API and moves to Home. Clicks keep the voice wait inside 1.5 s. */
function renderHome(synth: unknown) {
  vi.stubGlobal('speechSynthesis', synth);
  render(<App />);
  const engine = probe.engine();
  goHome(engine);
  return engine;
}

describe('Speak with a normal voice', () => {
  it('speaks one utterance with the whole sentence, shows it, and records Last_Spoken', () => {
    const { synth, spoken } = makeSynth([voice('fr-FR'), voice('en-US')]);
    const engine = renderHome(synth);
    click('I am thirsty');
    click('Tired');
    click('Speak');
    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.text).toBe('I am thirsty tired');
    expect(caption()).toHaveTextContent('I am thirsty tired');
    expect(caption()).not.toHaveTextContent(SOUND_NOTE);
    expect(hook().getLastSpoken?.()).toBe('I am thirsty tired');
    expect(engine.getState()).not.toBe('Paused');
  });

  it('cancels, then speaks again, on a repeated Speak', () => {
    const { synth, calls, spoken } = makeSynth([voice('en-US')]);
    renderHome(synth);
    click('I am thirsty');
    click('Speak');
    click('Speak');
    expect(calls).toEqual(['cancel', 'speak', 'cancel', 'speak']);
    expect(spoken.map((u) => u.text)).toEqual(['I am thirsty', 'I am thirsty']);
  });
});

describe('Speak when voices arrive late', () => {
  it('shows the sentence at once, with no Sound_Note, and speaks when voices arrive', () => {
    const { synth, spoken } = makeSynth([]);
    renderHome(synth);
    click('I am thirsty');
    click('Speak');
    expect(caption()).toHaveTextContent('I am thirsty');
    expect(spoken).toHaveLength(0);
    expect(hook().getLastSpoken?.()).toBe('I am thirsty');

    advance(500);
    expect(spoken).toHaveLength(0);
    synth.arrive([voice('fr-FR'), voice('en-GB')]);

    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.text).toBe('I am thirsty');
    expect((spoken[0]!.voice as { lang: string }).lang).toBe('en-GB');
    expect(caption()).not.toHaveTextContent(SOUND_NOTE);
    advance(2000);
    expect(caption()).not.toHaveTextContent(SOUND_NOTE);
  });
});

describe('Speak when voices never arrive', () => {
  it('shows the sentence at once and the Sound_Note after 1.5 s', () => {
    const { synth, spoken } = makeSynth([]);
    renderHome(synth);
    click('I am thirsty');
    click('Speak');
    expect(caption().textContent).toBe('I am thirsty');
    expect(hook().getLastSpoken?.()).toBe('I am thirsty');

    advance(1000);
    expect(caption().textContent).toBe('I am thirsty');
    advance(300);
    expect(caption()).toHaveTextContent(`I am thirsty ${SOUND_NOTE}`);
    expect(spoken).toHaveLength(0);
  });

  it('adds the Sound_Note at once for a Speak after the wait is over', () => {
    const { synth } = makeSynth([]);
    renderHome(synth);
    advance(2000);
    click('I am hungry');
    click('Speak');
    expect(caption()).toHaveTextContent(`I am hungry ${SOUND_NOTE}`);
  });

  it('does not add a Sound_Note to a newer Speak after Clear', () => {
    const { synth } = makeSynth([]);
    renderHome(synth);
    click('I am thirsty');
    click('Speak');
    click('Clear');
    advance(2000);
    expect(caption().textContent).toBe('');
  });
});

describe('Speak without speech support', () => {
  it('shows the sentence and the Sound_Note when speechSynthesis is missing', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    click('I am thirsty');
    click('Speak');
    expect(caption()).toHaveTextContent(`I am thirsty ${SOUND_NOTE}`);
    expect(hook().getLastSpoken?.()).toBe('I am thirsty');
    expect(engine.getState()).not.toBe('Paused');
  });

  it('keeps the Caption, shows the Sound_Note and keeps scanning when speech throws', () => {
    const { synth } = makeSynth([voice('en-US')]);
    synth.throwOnSpeak = true;
    const engine = renderHome(synth);
    selectByScanning(engine, 'needs', 'i-am-thirsty');
    selectByScanning(engine, 'actions', 'speak');
    expect(caption()).toHaveTextContent(`I am thirsty ${SOUND_NOTE}`);
    expect(hook().getLastSpoken?.()).toBe('I am thirsty');
    expect(engine.getState()).not.toBe('Paused');
    const before = probe.events('highlight').length;
    advance(5000);
    expect(probe.events('highlight').length).toBeGreaterThan(before);
  });
});

describe('Speak with an empty sentence', () => {
  it('shows "Choose a phrase first", speaks nothing and leaves Last_Spoken empty', () => {
    const { synth, calls } = makeSynth([voice('en-US')]);
    renderHome(synth);
    click('Speak');
    expect(caption()).toHaveTextContent(CHOOSE_PHRASE_FIRST);
    expect(calls).toEqual([]);
    expect(hook().getLastSpoken?.()).toBe('');
  });
});

describe('Undo and Last_Spoken', () => {
  it('does not change Last_Spoken', () => {
    const { synth } = makeSynth([voice('en-US')]);
    renderHome(synth);
    click('I am thirsty');
    click('Speak');
    click('Tired');
    click('Undo');
    expect(hook().getLastSpoken?.()).toBe('I am thirsty');
    click('Undo');
    click('Undo');
    expect(hook().getLastSpoken?.()).toBe('I am thirsty');
  });
});

describe('Caption and page hook', () => {
  it('shows the Caption as plain text and opens no dialog', () => {
    const { synth } = makeSynth([voice('en-US')]);
    const engine = renderHome(synth);
    click('I am thirsty');
    click('Speak');
    expect(caption().tagName).toBe('P');
    expect(caption().querySelector('button, [role="dialog"], dialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(engine.isDialogOpen()).toBe(false);
  });

  it('installs window.__neverTrapped with a live engine and getLastSpoken', () => {
    const { synth } = makeSynth([voice('en-US')]);
    vi.stubGlobal('speechSynthesis', synth);
    render(<App />);
    const engine = probe.engine();
    expect(window.__neverTrapped).toBeDefined();
    expect(typeof hook().getLastSpoken).toBe('function');
    expect(hook().getLastSpoken?.()).toBe('');
    expect(hook().getState()).toBe(engine.getState());
    goHome(engine);
    expect(hook().getFocusId()).toBe(engine.getFocusId());
  });

  it('has the "sentence" and "caption" test ids', () => {
    const { synth } = makeSynth([voice('en-US')]);
    renderHome(synth);
    expect(screen.getByTestId('sentence')).toBeInTheDocument();
    expect(screen.getByTestId('caption')).toBeInTheDocument();
  });
});
