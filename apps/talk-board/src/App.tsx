import { useCallback, useLayoutEffect, useEffect, useRef, useState } from 'react';
import { ScanEngine, type ScanEvent, type ScanTreeSpec } from '@nevertrapped/scan-core';
import { Caption, captionRepeatsSentence, type CaptionValue } from './components/Caption';
import { ScanGroupView, type ScanItemView } from './components/ScanGroupView';
import { ScreenShell, type ScreenName } from './components/ScreenShell';
import { SentenceBar } from './components/SentenceBar';
import { PHRASE_GROUPS, slugify, tileLabel } from './data/phrases';
import { CHOOSE_PHRASE_FIRST, START_HOW_TEXT, START_NOTE_TEXT, START_WHO_FOR_TEXT } from './data/text';
import { appendPhrase, formatSentence, undoPhrase } from './state/sentenceStore';
import {
  MAX_SPEED_MS,
  MIN_SPEED_MS,
  SPEED_STEP_MS,
  formatSeconds,
  loadSettings,
  saveSettings,
  type SwitchKey,
} from './state/settingsStore';
import { createSpeechService, type SpeechService } from './speech/speechService';
import { HOW_IT_WORKS_LINE } from '@nevertrapped/ui-theme';
import { installNeverTrappedHook } from '@nevertrapped/journeys/page-hook';

/** Press_Budget: the most presses any control may need. */
const PRESS_BUDGET = 12;

/** Room around a highlighted item when it is scrolled into view: its 6 px outline, 2 px offset and slight growth. */
const SCROLL_ROOM_PX = 28;

/** How long a short message such as "Choose a phrase first" stays in the caption. */
export const MESSAGE_MS = 3000;

/**
 * Reads the real controls from the Content_Area, in page order, so the scan
 * tree always matches what is on screen. Item ids are the part of
 * `data-scan-id` after the group id.
 */
function buildSpec(content: HTMLElement, screen: ScreenName): ScanTreeSpec {
  const groups = Array.from(content.querySelectorAll<HTMLElement>('[data-scan-group]')).map((groupEl) => {
    const groupId = groupEl.dataset.scanGroup!;
    const items = Array.from(groupEl.querySelectorAll<HTMLElement>('[data-scan-id]')).map((el) => {
      const localId = el.dataset.scanId!.slice(groupId.length + 1);
      return localId === 'home' && screen !== 'home'
        ? { id: localId, element: el, kind: 'home' as const }
        : { id: localId, element: el };
    });
    return { id: groupId, element: groupEl, items };
  });
  // On Home the Action_Row sits above the phrases on screen, but the highlight
  // still visits the phrase groups first and the actions last, as before.
  if (screen === 'home') {
    groups.sort((a, b) => Number(a.id === 'actions') - Number(b.id === 'actions'));
  }
  return { screenId: screen, isHome: screen !== 'settings', groups };
}

export function App() {
  const [initialSettings] = useState(() => loadSettings());
  const engineRef = useRef<ScanEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ScanEngine({
      scanSpeedMs: initialSettings.scanSpeedMs,
      switchKey: initialSettings.switchKey,
      budget: PRESS_BUDGET,
    });
  }
  // Changes when the engine is replaced (a new switch key), so the screen redraws.
  const [, setEngineVersion] = useState(0);
  const [speedMs, setSpeedMs] = useState(initialSettings.scanSpeedMs);
  const [switchKey, setSwitchKey] = useState<SwitchKey>(initialSettings.switchKey);
  const [speedNote, setSpeedNote] = useState<string | null>(null);
  const [pausedByUser, setPausedByUser] = useState(false);
  const detachRef = useRef<(() => void) | null>(null);

  const [screen, setScreen] = useState<ScreenName>('start');
  const [phrases, setPhrases] = useState<string[]>([]);
  const [caption, setCaption] = useState<CaptionValue | null>(null);
  const sentence = formatSentence(phrases);

  const contentRef = useRef<HTMLElement | null>(null);
  const highlightedRef = useRef<HTMLElement | null>(null);
  const screenRef = useRef<ScreenName>('start');
  const lastSpokenRef = useRef('');
  const shownRef = useRef(false);
  const speakTokenRef = useRef(0);
  // Created once at app load so the voice wait starts then.
  const speechRef = useRef<SpeechService | null>(null);
  if (!speechRef.current) speechRef.current = createSpeechService();

  /**
   * Installs the tree for the current screen. If the build fails, the engine
   * keeps the previous screen, so the user is never left with nothing to scan.
   * `setTree` leaves the engine Paused, so `resume` continues scanning at once.
   */
  const installTree = useCallback((resume: boolean) => {
    const content = contentRef.current;
    const current = engineRef.current;
    if (!content || !current) return;
    try {
      current.setTree(buildSpec(content, screenRef.current));
      if (resume) current.resume();
    } catch (err) {
      console.error('Talk Board: the screen could not be set up.', err);
    }
  }, []);

  const goTo = useCallback((next: ScreenName) => {
    screenRef.current = next;
    setScreen(next);
  }, []);

  // New screen: install its tree. Scanning stays paused on first load only.
  useLayoutEffect(() => {
    const first = !shownRef.current;
    shownRef.current = true;
    installTree(!first);
  }, [screen, installTree]);

  /**
   * A pinned block (the sentence on a phone, the Settings title) stays at the
   * top while the content scrolls. Scroll padding keeps the highlighted item
   * clear of it and of the switch bar, so it is always fully in sight.
   */
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const pinned = content.querySelector<HTMLElement>('[data-pinned]');
    const update = () => {
      let covered = 0;
      if (pinned) {
        const style = window.getComputedStyle(pinned);
        if (style.position === 'sticky') {
          // Where the block's bottom edge sits once it is stuck to the top.
          const stickTop = (parseFloat(window.getComputedStyle(content).paddingTop) || 0) + (parseFloat(style.top) || 0);
          covered = Math.max(0, stickTop + pinned.offsetHeight);
        }
      }
      content.style.scrollPaddingTop = `${covered + SCROLL_ROOM_PX}px`;
      content.style.scrollPaddingBottom = `${SCROLL_ROOM_PX}px`;
    };
    update();
    window.addEventListener('resize', update);
    // The block grows when a caption shows: bring the highlighted item back into sight.
    const observer =
      typeof ResizeObserver === 'function' && pinned
        ? new ResizeObserver(() => {
            update();
            const el = highlightedRef.current;
            if (el?.isConnected && content.contains(el)) el.scrollIntoView({ block: 'nearest' });
          })
        : null;
    if (observer && pinned) observer.observe(pinned);
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [screen]);

  /** Starts an engine, points the page hook at it and listens to its events. Returns the cleanup. */
  const attach = useCallback(
    (eng: ScanEngine) => {
      eng.start(); // starts Paused
      installNeverTrappedHook(eng, { getLastSpoken: () => lastSpokenRef.current });
      return eng.onEvent((e: ScanEvent) => {
        if (e.type === 'resume') {
          setPausedByUser(false);
          if (screenRef.current === 'start') goTo('home');
        }
        if (e.type === 'highlight') {
          const tree = eng.getTree();
          if (!tree) return;
          const group = tree.groups.find((g) => g.id === e.targetId);
          const item = group ? null : tree.groups.flatMap((g) => g.items).find((i) => i.id === e.targetId);
          const el = group ? group.element : item?.element;
          highlightedRef.current = el ?? null;
          // No smooth motion: the highlight must be fully in sight the moment it lands.
          if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        }
      });
    },
    [goTo],
  );

  useEffect(() => {
    detachRef.current = attach(engineRef.current!);
    return () => {
      detachRef.current?.();
      engineRef.current?.destroy();
    };
  }, [attach]);

  // A short message clears itself; a spoken sentence stays until Clear or the next Speak.
  useEffect(() => {
    if (caption?.text !== CHOOSE_PHRASE_FIRST) return;
    const timer = setTimeout(() => setCaption((c) => (c?.text === CHOOSE_PHRASE_FIRST ? null : c)), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [caption]);

  useEffect(() => {
    if (!speechRef.current) speechRef.current = createSpeechService();
    return () => {
      speechRef.current?.dispose();
      speechRef.current = null;
    };
  }, []);

  const onSelectPhrase = (text: string) => {
    setPhrases((p) => appendPhrase(p, text));
    installTree(true); // highlight returns to the first group, no visible pause
  };

  const onClear = () => {
    speakTokenRef.current++;
    setPhrases([]);
    setCaption(null);
    installTree(true);
  };

  const onUndo = () => {
    if (phrases.length === 0) return;
    setPhrases(undoPhrase(phrases));
  };

  const onSpeak = () => {
    if (phrases.length === 0) {
      speakTokenRef.current++;
      setCaption({ text: CHOOSE_PHRASE_FIRST, soundNote: false });
      return;
    }
    const text = sentence;
    const token = ++speakTokenRef.current;
    lastSpokenRef.current = text;
    setCaption({ text, soundNote: false });
    speechRef.current?.speak(text, () => {
      if (token === speakTokenRef.current) setCaption({ text, soundNote: true });
    });
  };

  const changeSpeed = (delta: number) => {
    const next = speedMs + delta;
    if (next > MAX_SPEED_MS) {
      setSpeedNote('This is the slowest speed');
      return;
    }
    if (next < MIN_SPEED_MS) {
      setSpeedNote('This is the fastest speed');
      return;
    }
    engineRef.current?.setScanSpeed(next);
    setSpeedMs(next);
    setSpeedNote(null);
    saveSettings({ scanSpeedMs: next, switchKey });
  };

  /**
   * The engine reads one key for its whole life, so a new key means a new
   * engine: same speed and budget, same screen, scanning on straight away.
   * Sentence, caption and speech live in App state, so they carry over.
   */
  const onChooseKey = (key: SwitchKey) => {
    if (key === switchKey) return;
    saveSettings({ scanSpeedMs: speedMs, switchKey: key });
    setSwitchKey(key);
    const content = contentRef.current;
    detachRef.current?.();
    engineRef.current?.destroy();
    const next = new ScanEngine({ scanSpeedMs: speedMs, switchKey: key, budget: PRESS_BUDGET });
    engineRef.current = next;
    detachRef.current = attach(next);
    if (content) {
      try {
        next.setTree(buildSpec(content, screenRef.current));
        next.resume();
      } catch (err) {
        console.error('Talk Board: the screen could not be set up.', err);
      }
    }
    setEngineVersion((v) => v + 1);
  };

  /** `engine.pause()` is ignored inside a click, so pause by reinstalling the tree and not resuming. */
  const onPauseScanning = () => {
    setPausedByUser(true);
    installTree(false);
  };

  /**
   * A tap on the switch bar goes through the same input path as the switch
   * key: one key down and up on the document. So taps and key presses share
   * the engine's debounce, and two quick taps never both count.
   */
  const press = () => {
    const key = engineRef.current?.getConfig().switchKey;
    if (key === undefined) return;
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
  };

  if (screen === 'start') {
    const items: ScanItemView[] = [{ id: 'begin', label: 'Start', onSelect: () => goTo('home') }];
    return (
      <ScreenShell screen="start" onSwitchPress={press} contentRef={contentRef} engine={engineRef.current}>
        <h1>Talk Board</h1>
        <p className="start-who">{START_WHO_FOR_TEXT}</p>
        <p className="start-how">{START_HOW_TEXT}</p>
        <p className="start-note">{START_NOTE_TEXT}</p>
        <ScanGroupView id="start" items={items} />
      </ScreenShell>
    );
  }

  if (screen === 'settings') {
    const navItems: ScanItemView[] = [
      { id: 'home', label: 'Home', onSelect: () => goTo('home') },
      { id: 'slower', label: 'Slower', onSelect: () => changeSpeed(SPEED_STEP_MS) },
      { id: 'faster', label: 'Faster', onSelect: () => changeSpeed(-SPEED_STEP_MS) },
    ];
    const mark = (key: SwitchKey, name: string) => (switchKey === key ? `${name} (current choice)` : name);
    const keyItems: ScanItemView[] = [
      { id: 'space', label: mark(' ', 'Space'), onSelect: () => onChooseKey(' ') },
      { id: 'enter', label: mark('Enter', 'Enter'), onSelect: () => onChooseKey('Enter') },
    ];
    const pauseItems: ScanItemView[] = [
      { id: 'pause-scanning', label: 'Pause scanning now', onSelect: onPauseScanning },
    ];
    return (
      <ScreenShell screen="settings" onSwitchPress={press} contentRef={contentRef} engine={engineRef.current}>
        <h1 data-pinned="">Settings</h1>
        <ScanGroupView id="nav" items={navItems} />
        <p data-testid="speed">Scan speed: {formatSeconds(speedMs)}</p>
        {speedNote ? <p data-testid="speed-note">{speedNote}</p> : null}
        <ScanGroupView id="switch-key" label="Switch key" items={keyItems} />
        <ScanGroupView id="pause-group" label="Pause" items={pauseItems} />
        {pausedByUser ? <p data-testid="paused-note">Scanning is paused. Press to start again.</p> : null}
      </ScreenShell>
    );
  }

  const actions: ScanItemView[] = [
    { id: 'speak', label: 'Speak', onSelect: onSpeak },
    { id: 'undo', label: 'Undo', onSelect: onUndo },
    { id: 'clear', label: 'Clear', onSelect: onClear },
    { id: 'settings', label: 'Settings', onSelect: () => goTo('settings') },
  ];

  return (
    <ScreenShell screen="home" onSwitchPress={press} contentRef={contentRef} engine={engineRef.current}>
      <div className="home-header">
        <h1>Talk Board</h1>
        <p className="how-it-works">{HOW_IT_WORKS_LINE}</p>
      </div>
      <div className="home-top">
        <div className="sentence-dock" data-pinned="">
          <SentenceBar sentence={sentence} spoken={captionRepeatsSentence(caption, sentence)} />
          <Caption caption={caption} sentence={sentence} />
        </div>
        <ScanGroupView id="actions" label="Actions" items={actions} />
      </div>
      <div className="phrase-grid">
        {PHRASE_GROUPS.map((g) => (
          <ScanGroupView
            key={g.id}
            id={g.id}
            label={g.label}
            icon={g.icon}
            items={g.phrases.map((text) => ({
              id: slugify(text),
              label: tileLabel(text),
              icon: g.phraseIcons[tileLabel(text)],
              onSelect: () => onSelectPhrase(text),
            }))}
          />
        ))}
      </div>
      <p className="footer-note">Talk Board is a communication aid prototype.</p>
    </ScreenShell>
  );
}
