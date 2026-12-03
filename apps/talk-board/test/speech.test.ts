import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { VOICE_WAIT_MS, createSpeechService, pickVoice } from '../src/speech/speechService';

interface FakeUtterance {
  text: string;
  voice?: unknown;
}

class FakeUtteranceImpl implements FakeUtterance {
  voice?: unknown;
  constructor(public text: string) {}
}

function voice(lang: string, name = lang) {
  return { lang, name } as unknown as SpeechSynthesisVoice;
}

function makeSynth(initial: SpeechSynthesisVoice[] = []) {
  const target = new EventTarget();
  const calls: string[] = [];
  const spoken: FakeUtterance[] = [];
  const synth = {
    voices: initial,
    getVoices() {
      return this.voices;
    },
    cancel: vi.fn(() => {
      calls.push('cancel');
    }),
    speak: vi.fn((u: FakeUtterance) => {
      calls.push('speak');
      spoken.push(u);
    }),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    fire() {
      target.dispatchEvent(new Event('voiceschanged'));
    },
  };
  return { synth, calls, spoken };
}

const asSynth = (s: unknown) => s as SpeechSynthesis;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtteranceImpl);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('speech service', () => {
  it('speaks the whole sentence once with a normal voice', () => {
    const en = voice('en-US');
    const { synth, spoken } = makeSynth([voice('fr-FR'), en]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    const onNoVoice = vi.fn();
    svc.speak('I am thirsty. I am hungry', onNoVoice);
    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.text).toBe('I am thirsty. I am hungry');
    expect(spoken[0]!.voice).toBe(en);
    expect(onNoVoice).not.toHaveBeenCalled();
  });

  it('calls onNoVoice when the speech API is missing', () => {
    const svc = createSpeechService({ synth: undefined });
    const onNoVoice = vi.fn();
    svc.speak('hello', onNoVoice);
    expect(onNoVoice).toHaveBeenCalledTimes(1);
  });

  it('calls onNoVoice when speak() lacks or the synth throws', () => {
    const { synth } = makeSynth([voice('en-US')]);
    synth.speak.mockImplementation(() => {
      throw new Error('boom');
    });
    const svc = createSpeechService({ synth: asSynth(synth) });
    const onNoVoice = vi.fn();
    expect(() => svc.speak('hello', onNoVoice)).not.toThrow();
    expect(onNoVoice).toHaveBeenCalledTimes(1);

    const noSpeak = createSpeechService({ synth: asSynth({ getVoices: () => [voice('en')] }) });
    const cb = vi.fn();
    noSpeak.speak('hello', cb);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('cancels before speaking again on a repeated Speak', () => {
    const { synth, calls } = makeSynth([voice('en-GB')]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    svc.speak('one', vi.fn());
    svc.speak('one', vi.fn());
    expect(calls).toEqual(['cancel', 'speak', 'cancel', 'speak']);
  });

  it('waits for late voices and then speaks with the en-GB voice', () => {
    const { synth, spoken } = makeSynth([]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    const onNoVoice = vi.fn();
    svc.speak('I need help', onNoVoice);
    vi.advanceTimersByTime(800);
    expect(spoken).toHaveLength(0);

    const gb = voice('en-GB');
    synth.voices = [voice('fr-FR'), gb];
    synth.fire();

    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.text).toBe('I need help');
    expect(spoken[0]!.voice).toBe(gb);
    expect(onNoVoice).not.toHaveBeenCalled();

    vi.advanceTimersByTime(VOICE_WAIT_MS);
    expect(onNoVoice).not.toHaveBeenCalled();
    expect(spoken).toHaveLength(1);
  });

  it('keeps only the newest request while voices are unknown', () => {
    const { synth, spoken } = makeSynth([]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    svc.speak('first', vi.fn());
    svc.speak('second', vi.fn());
    synth.voices = [voice('en-US')];
    synth.fire();
    expect(spoken.map((u) => u.text)).toEqual(['second']);
  });

  it('calls onNoVoice after 1.5 s when voices never arrive, and at once afterwards', () => {
    const { synth, spoken } = makeSynth([]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    const first = vi.fn();
    svc.speak('hello', first);
    vi.advanceTimersByTime(VOICE_WAIT_MS - 1);
    expect(first).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(first).toHaveBeenCalledTimes(1);

    const second = vi.fn();
    svc.speak('again', second);
    expect(second).toHaveBeenCalledTimes(1);
    expect(spoken).toHaveLength(0);
  });

  it('uses voices that appear without an event when the timer ends', () => {
    const { synth, spoken } = makeSynth([]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    const onNoVoice = vi.fn();
    svc.speak('hello', onNoVoice);
    synth.voices = [voice('en-US')];
    vi.advanceTimersByTime(VOICE_WAIT_MS);
    expect(spoken).toHaveLength(1);
    expect(onNoVoice).not.toHaveBeenCalled();
  });

  it('treats an empty list after voiceschanged as none', () => {
    const { synth, spoken } = makeSynth([]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    const pending = vi.fn();
    svc.speak('hello', pending);
    synth.fire();
    expect(pending).toHaveBeenCalledTimes(1);
    const later = vi.fn();
    svc.speak('again', later);
    expect(later).toHaveBeenCalledTimes(1);
    expect(spoken).toHaveLength(0);
  });

  it('speaks on the next Speak when voices arrive after none', () => {
    const { synth, spoken } = makeSynth([]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    vi.advanceTimersByTime(VOICE_WAIT_MS);
    const onNoVoice = vi.fn();
    svc.speak('lost', onNoVoice);
    expect(onNoVoice).toHaveBeenCalledTimes(1);

    synth.voices = [voice('en-US')];
    synth.fire();
    const again = vi.fn();
    svc.speak('found', again);
    expect(again).not.toHaveBeenCalled();
    expect(spoken.map((u) => u.text)).toEqual(['found']);
  });

  it('uses the browser default voice when no English voice exists', () => {
    const { synth, spoken } = makeSynth([voice('fr-FR'), voice('de-DE')]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    const onNoVoice = vi.fn();
    svc.speak('hello', onNoVoice);
    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.voice).toBeUndefined();
    expect(onNoVoice).not.toHaveBeenCalled();
  });

  it('stops reacting after dispose', () => {
    const { synth, spoken } = makeSynth([]);
    const svc = createSpeechService({ synth: asSynth(synth) });
    svc.speak('hello', vi.fn());
    svc.dispose();
    synth.voices = [voice('en-US')];
    synth.fire();
    vi.advanceTimersByTime(VOICE_WAIT_MS);
    expect(spoken).toHaveLength(0);
  });
});

describe('speech properties', () => {
  // Feature: talk-board, Property 22: The chosen voice is English whenever one exists
  // **Validates: Requirements 4.11, 4.12, 4.13**
  const langArb = fc.oneof(
    fc.constantFrom('en', 'en-US', 'en-GB', 'EN-au', 'En_IN', 'fr-FR', 'de-DE', 'hi-IN', 'es-ES', 'ja-JP', ''),
    fc.stringMatching(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2})?$/),
  );
  const voicesArb = fc.array(langArb, { maxLength: 8 }).map((langs) => langs.map((l, i) => voice(l, `v${i}`)));

  it('Property 22: picks the first English voice when one exists, else the default', () => {
    fc.assert(
      fc.property(voicesArb, fc.string({ minLength: 1 }), (voices, text) => {
        const { synth, spoken } = makeSynth(voices);
        const svc = createSpeechService({ synth: asSynth(synth) });
        const onNoVoice = vi.fn();
        svc.speak(text, onNoVoice);
        svc.dispose();

        const firstEnglish = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        expect(pickVoice(voices)).toBe(firstEnglish);
        if (voices.length === 0) {
          // Unknown until the wait ends; nothing spoken yet and no error.
          expect(spoken).toHaveLength(0);
          return;
        }
        expect(spoken).toHaveLength(1);
        expect(spoken[0]!.text).toBe(text);
        expect(spoken[0]!.voice).toBe(firstEnglish);
        expect(onNoVoice).not.toHaveBeenCalled();
      }),
      { numRuns: 100 },
    );
  });

  it('Property 22: late voices are chosen the same way', () => {
    fc.assert(
      fc.property(voicesArb.filter((v) => v.length > 0), (voices) => {
        const { synth, spoken } = makeSynth([]);
        const svc = createSpeechService({ synth: asSynth(synth) });
        svc.speak('hi', vi.fn());
        synth.voices = voices;
        synth.fire();
        svc.dispose();
        expect(spoken).toHaveLength(1);
        expect(spoken[0]!.voice).toBe(voices.find((v) => v.lang.toLowerCase().startsWith('en')));
      }),
      { numRuns: 100 },
    );
  });
});
