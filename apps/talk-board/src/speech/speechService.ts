/** How long a Speak waits for voices to load before giving up (Requirement 4.6). */
export const VOICE_WAIT_MS = 1500;

export type VoiceState = 'unknown' | 'ready' | 'none';

/** First voice whose lang starts with "en" (any case); undefined means the browser default voice. */
export function pickVoice<T extends { lang: string }>(voices: readonly T[]): T | undefined {
  return voices.find((v) => typeof v.lang === 'string' && v.lang.toLowerCase().startsWith('en'));
}

export interface SpeechService {
  /** Speaks now, waits until voices are known, or calls onNoVoice. Never throws. */
  speak(text: string, onNoVoice: () => void): void;
  dispose(): void;
}

export interface SpeechServiceOptions {
  synth?: SpeechSynthesis | undefined;
  setTimeout?: typeof setTimeout;
  clearTimeout?: typeof clearTimeout;
  waitMs?: number;
}

interface Pending {
  text: string;
  onNoVoice: () => void;
}

export function createSpeechService(opts: SpeechServiceOptions = {}): SpeechService {
  const synth: SpeechSynthesis | undefined =
    'synth' in opts ? opts.synth : (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  const setT = (fn: () => void, ms: number): ReturnType<typeof setTimeout> =>
    opts.setTimeout ? opts.setTimeout(fn, ms) : globalThis.setTimeout(fn, ms);
  const clearT = (id: ReturnType<typeof setTimeout>): void =>
    opts.clearTimeout ? opts.clearTimeout(id) : globalThis.clearTimeout(id);
  const waitMs = opts.waitMs ?? VOICE_WAIT_MS;

  let state: VoiceState = 'unknown';
  let pending: Pending | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const readVoices = (): SpeechSynthesisVoice[] => {
    try {
      return Array.from(synth?.getVoices?.() ?? []);
    } catch {
      return [];
    }
  };

  const clearTimer = () => {
    if (timer !== null) {
      clearT(timer);
      timer = null;
    }
  };

  const speakNow = (text: string, onNoVoice: () => void) => {
    try {
      if (!synth) throw new Error('no speech');
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(readVoices());
      if (voice) utterance.voice = voice;
      synth.speak(utterance);
    } catch {
      onNoVoice();
    }
  };

  const settle = (next: 'ready' | 'none') => {
    state = next;
    clearTimer();
    const p = pending;
    pending = null;
    if (!p) return;
    if (next === 'ready') speakNow(p.text, p.onNoVoice);
    else p.onNoVoice();
  };

  const onVoicesChanged = () => {
    if (disposed) return;
    settle(readVoices().length > 0 ? 'ready' : 'none');
  };

  if (!synth || typeof synth.speak !== 'function') {
    state = 'none';
  } else {
    if (readVoices().length > 0) state = 'ready';
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', onVoicesChanged);
    } else {
      (synth as { onvoiceschanged: unknown }).onvoiceschanged = onVoicesChanged;
    }
    if (state === 'unknown') {
      timer = setT(() => {
        timer = null;
        if (disposed || state !== 'unknown') return;
        settle(readVoices().length > 0 ? 'ready' : 'none');
      }, waitMs);
    }
  }

  return {
    speak(text, onNoVoice) {
      if (disposed || state === 'none') {
        if (state === 'none' && synth && typeof synth.speak === 'function' && readVoices().length > 0) {
          // Voices may have arrived without an event.
          state = 'ready';
          speakNow(text, onNoVoice);
          return;
        }
        onNoVoice();
        return;
      }
      if (state === 'unknown') {
        pending = { text, onNoVoice };
        return;
      }
      speakNow(text, onNoVoice);
    },
    dispose() {
      disposed = true;
      pending = null;
      clearTimer();
      if (synth) {
        if (typeof synth.removeEventListener === 'function') {
          synth.removeEventListener('voiceschanged', onVoicesChanged);
        } else {
          (synth as { onvoiceschanged: unknown }).onvoiceschanged = null;
        }
      }
    },
  };
}
