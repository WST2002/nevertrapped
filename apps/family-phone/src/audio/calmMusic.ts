/**
 * Calm music made with Web Audio. A soft chord of sine waves, with a
 * 1 second fade in and a 1 second fade out. No audio files are used.
 */

export interface CalmMusicHandle {
  stop(): void;
}

type AudioContextCtor = typeof AudioContext;

const CHORD_HZ = [220, 277.18, 329.63]; // A3, C#4, E4: a soft A major chord
const FADE_S = 1;
const PEAK_GAIN = 0.2;

function getAudioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext;
}

export function isWebAudioAvailable(): boolean {
  return getAudioContextCtor() !== undefined;
}

export function startCalmMusic(): CalmMusicHandle {
  const Ctx = getAudioContextCtor();
  if (!Ctx) {
    throw new Error('Web Audio is not available');
  }
  const ctx = new Ctx();
  // Some browsers start suspended until a user gesture; a press counts.
  if (typeof ctx.resume === 'function') {
    void Promise.resolve(ctx.resume()).catch(() => {});
  }

  const master = ctx.createGain();
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.gain.linearRampToValueAtTime(PEAK_GAIN, ctx.currentTime + FADE_S);
  master.connect(ctx.destination);

  const oscillators = CHORD_HZ.map((hz) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz;
    osc.connect(master);
    osc.start();
    return osc;
  });

  let stopped = false;
  return {
    stop(): void {
      if (stopped) return;
      stopped = true;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + FADE_S);
      setTimeout(() => {
        for (const osc of oscillators) {
          try {
            osc.stop();
          } catch {
            // already stopped
          }
        }
        try {
          void Promise.resolve(ctx.close()).catch(() => {});
        } catch {
          // already closed
        }
      }, FADE_S * 1000 + 50);
    },
  };
}
