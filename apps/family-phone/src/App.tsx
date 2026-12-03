import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import type { ScanEngine, ScanTreeSpec } from '@nevertrapped/scan-core';
import { ScanGroupView, type ScanItemView } from './components/ScanGroupView';
import { ScreenShell, type ScreenName } from './components/ScreenShell';
import { SwitchArea } from './components/SwitchArea';
import { isWebAudioAvailable, startCalmMusic, type CalmMusicHandle } from './audio/calmMusic';
import { FAMILY_PHONE_HOW_IT_WORKS_LINE } from '@nevertrapped/ui-theme';
import { appEventLog } from './eventLog';
import { loadSettings } from './settings/settingsStore';
import { SettingsScreen, type SwitchKeyChoice } from './screens/SettingsScreen';

export interface AppProps {
  /** The one engine, already started by main.tsx. */
  engine: ScanEngine;
  /** Called after Save when the Switch_Key changed; the host swaps in an engine that uses it. */
  onSwitchKeyChange?: (key: SwitchKeyChoice) => void;
}

/** The start screen's one scan item. The bar below shows the "Press ... to start" line. */
export const START_TEXT = 'Start';

export const START_WHO_FOR_TEXT = 'For older people and anyone who finds small buttons hard.';
export const START_NOTE_TEXT = 'Communication aid prototype';

/** Screens that are not the Home_Screen need their own route home. */
const HOME_SCREENS: ReadonlySet<ScreenName> = new Set(['start', 'home']);

/**
 * Reads the real controls from the screen, in page order, so the scan tree
 * always matches what is on screen. Item ids are the part of `data-scan-id`
 * after the group id.
 */
export function buildSpec(content: HTMLElement, screen: ScreenName): ScanTreeSpec {
  const groups = Array.from(content.querySelectorAll<HTMLElement>('[data-scan-group]')).map((groupEl) => {
    const groupId = groupEl.dataset.scanGroup!;
    const items = Array.from(groupEl.querySelectorAll<HTMLElement>('[data-scan-id]')).map((el) => {
      const localId = el.dataset.scanId!.slice(groupId.length + 1);
      return localId === 'home' && !HOME_SCREENS.has(screen)
        ? { id: localId, element: el, kind: 'home' as const }
        : { id: localId, element: el };
    });
    return { id: groupId, element: groupEl, items };
  });
  return { screenId: screen, isHome: HOME_SCREENS.has(screen), groups };
}


export const NO_CALL_LINK_TEXT = 'No call link yet. Ask your family to add one in Settings.';

export function callQuestion(contactName: string): string {
  return `Call ${contactName} now?`;
}

/** The new tab may still need a moment, so the screen says the call is opening. */
export function callingText(contactName: string): string {
  const name = contactName.trim();
  return name ? `Opening video call with ${name}...` : 'Opening video call...';
}

/** The name the other person sees for this phone in a Jitsi call. */
export const CALLER_DISPLAY_NAME = 'Family Phone';

/**
 * Jitsi (meet.jit.si) shows a pre-join page with a name box and a join button
 * that a switch user cannot reach in the new tab. These link settings skip it.
 * Every other link is opened exactly as saved.
 */
export function callLinkToOpen(link: string, displayName: string): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return link;
  }
  if (url.hostname !== 'meet.jit.si' || !/^https?:$/.test(url.protocol)) return link;
  const extra = `config.prejoinConfig.enabled=false&userInfo.displayName=${encodeURIComponent(JSON.stringify(displayName))}`;
  const hashAt = link.indexOf('#');
  if (hashAt < 0) return `${link}#${extra}`;
  return hashAt === link.length - 1 ? `${link}${extra}` : `${link}&${extra}`;
}

/** Reads the dialog's controls into a dialog tree spec. */
function buildDialogSpec(dialogEl: HTMLElement): ScanTreeSpec {
  const spec = buildSpec(dialogEl, 'home');
  return { ...spec, screenId: 'call-dialog', isHome: true };
}

/**
 * The Call_Dialog. It covers the Home_Screen, has its own Switch_Area and
 * always shows a way back: "Back" next to "Call now", or "Go back" when no
 * call link is saved.
 */
function CallDialog({
  engine,
  dialogRef,
  contactName,
  hasLink,
  onCallNow,
  onClose,
}: {
  engine: ScanEngine;
  dialogRef: Ref<HTMLDivElement>;
  contactName: string;
  hasLink: boolean;
  onCallNow: () => void;
  onClose: () => void;
}) {
  const items: ScanItemView[] = hasLink
    ? [
        { id: 'call-now', label: 'Call now', onSelect: onCallNow },
        { id: 'back', label: 'Back', onSelect: onClose },
      ]
    : [{ id: 'go-back', label: 'Go back', onSelect: onClose }];
  return (
    <div className="dialog" role="dialog" aria-modal="true" data-screen="call-dialog" ref={dialogRef}>
      <div className="dialog-content">
        <p className="dialog-text">{hasLink ? callQuestion(contactName) : NO_CALL_LINK_TEXT}</p>
        <ScanGroupView id="main" items={items} big />
      </div>
      <SwitchArea engine={engine} />
    </div>
  );
}

export const NEW_TAB_TEXT = 'The call opens in a new tab. A helper can close it.';

/**
 * The Call_Screen: opens the call link once and says whose call is opening.
 * The new tab takes the keyboard, so the screen says a helper closes it;
 * Home stays here for when the switch works on this page again.
 */
function CallScreen({ contactName, callLink, goHome }: { contactName: string; callLink: string; goHome: () => void }) {
  const text = callingText(contactName);
  useEffect(() => {
    appEventLog.record(text);
    if (callLink) window.open(callLinkToOpen(callLink, CALLER_DISPLAY_NAME), '_blank', 'noopener');
    // Runs once, when the screen shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const items: ScanItemView[] = [{ id: 'home', label: 'Home', onSelect: goHome }];
  return (
    <>
      <h1>{text}</h1>
      {callLink ? <p className="screen-note">{NEW_TAB_TEXT}</p> : null}
      <ScanGroupView id="main" items={items} big />
    </>
  );
}

export const MUSIC_PLAYING_TEXT = 'Music playing';
export const MUSIC_STOPPED_TEXT = 'Music stopped';
export const NO_SOUND_TEXT = 'Sound is not available on this device.';

/**
 * The Music_Screen. Scan order is Play/Stop, Home, then the engine's Pause and
 * Back, so Stop comes before Back. The first item is one control that says
 * Stop while the music plays and Play when it is stopped, so the music can be
 * started again. Sound stops on Stop and on any unmount.
 */
function MusicScreen({ goHome }: { goHome: () => void }) {
  const [available] = useState(() => isWebAudioAvailable());
  const [playing, setPlaying] = useState(false);
  const handleRef = useRef<CalmMusicHandle | null>(null);

  const stopSound = useCallback(() => {
    const handle = handleRef.current;
    handleRef.current = null;
    if (handle) handle.stop();
  }, []);

  const play = useCallback(() => {
    try {
      handleRef.current = startCalmMusic();
      setPlaying(true);
      appEventLog.record(MUSIC_PLAYING_TEXT);
    } catch (err) {
      console.error('Family Phone: the music could not start.', err);
      appEventLog.record(NO_SOUND_TEXT);
    }
  }, []);

  useEffect(() => {
    if (!available) {
      appEventLog.record(NO_SOUND_TEXT);
      return undefined;
    }
    play();
    return stopSound;
  }, [available, play, stopSound]);

  const onStop = () => {
    stopSound();
    setPlaying(false);
    appEventLog.record(MUSIC_STOPPED_TEXT);
  };

  const items: ScanItemView[] = [];
  if (available) {
    items.push(
      playing
        ? { id: 'play-stop', label: 'Stop', onSelect: onStop }
        : { id: 'play-stop', label: 'Play', onSelect: play },
    );
  }
  items.push({ id: 'home', label: 'Home', onSelect: () => goHome() });

  let text = NO_SOUND_TEXT;
  if (available) text = playing ? MUSIC_PLAYING_TEXT : MUSIC_STOPPED_TEXT;
  return (
    <>
      <h1>{text}</h1>
      <ScanGroupView id="main" items={items} big />
    </>
  );
}

export const NO_PHONE_TEXT = 'No phone number yet. Ask your family to add one in Settings.';

/** Keeps only the characters a `tel:` link needs. Calls are never placed in code. */
function telHref(phoneNumber: string): string {
  const digits = phoneNumber.replace(/[^\d+*#,;]/g, '');
  return digits ? `tel:${digits}` : '';
}

/** "Call Riya: " before the number; just "Call " when no name is saved. */
function callPrefix(contactName: string): string {
  const name = contactName.trim();
  return name ? `Call ${name}: ` : 'Call ';
}

/** Shown after the number is chosen: a desktop may open nothing, so say what should happen. */
export function phoneOpeningText(contactName: string, phoneNumber: string): string {
  const who = contactName.trim() || phoneNumber.trim();
  return `Opening your phone app to call ${who}...`;
}

/**
 * The Emergency_Screen. Shows the contact in large text. The phone number is a
 * real `tel:` link, so the device decides how to place the call.
 */
function EmergencyScreen({ goHome }: { goHome: () => void }) {
  const [info] = useState(() => {
    const s = loadSettings();
    return { contactName: s.contactName, phoneNumber: s.phoneNumber.trim() };
  });
  const href = telHref(info.phoneNumber);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef<HTMLParagraphElement | null>(null);
  const openingText = phoneOpeningText(info.contactName, info.phoneNumber);
  // The line sits below the buttons: keep it above the switch bar.
  useEffect(() => {
    if (opening) openingRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [opening]);
  useEffect(() => {
    appEventLog.record(href ? `${info.contactName} ${info.phoneNumber}` : NO_PHONE_TEXT);
    // Runs once, when the screen shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const items: ScanItemView[] = [];
  if (href) {
    items.push({
      id: 'phone',
      label: (
        <>
          {callPrefix(info.contactName)}
          <span className="emergency-number">{info.phoneNumber}</span>
        </>
      ),
      onSelect: () => {
        setOpening(true);
        appEventLog.record(openingText);
      },
      href,
      className: 'emergency-text emergency-call',
    });
  }
  items.push({ id: 'home', label: 'Home', onSelect: goHome });
  return (
    <>
      <h1>Emergency contact</h1>
      <p className="emergency-text">{info.contactName}</p>
      {href ? null : <p className="emergency-text">{NO_PHONE_TEXT}</p>}
      <ScanGroupView id="main" items={items} />
      <p className="screen-note" data-testid="phone-opening" aria-live="polite" ref={openingRef}>
        {opening ? openingText : ''}
      </p>
    </>
  );
}

export function App({ engine, onSwitchKeyChange }: AppProps) {
  const [screen, setScreen] = useState<ScreenName>('start');
  const [callDialogOpen, setCallDialogOpen] = useState(false);
  const [callInfo, setCallInfo] = useState(() => {
    const s = loadSettings();
    return { contactName: s.contactName, callLink: s.callLink };
  });
  const contentRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const dialogOpenRef = useRef(false);
  const screenRef = useRef<ScreenName>('start');
  const shownRef = useRef(false);

  const goTo = useCallback((next: ScreenName) => {
    screenRef.current = next;
    setScreen(next);
  }, []);
  const goHome = useCallback(() => goTo('home'), [goTo]);

  /**
   * Installs the tree for the current screen. If the build fails, the engine
   * keeps the previous screen. `setTree` leaves the engine Paused, so
   * `resume` continues scanning at once.
   */
  const installTree = useCallback(
    (resume: boolean) => {
      const content = contentRef.current;
      if (!content) return;
      try {
        engine.setTree(buildSpec(content, screenRef.current));
        if (resume) engine.resume();
      } catch (err) {
        console.error('Family Phone: the screen could not be set up.', err);
      }
    },
    [engine],
  );

  // New screen: start at the top, then install its tree. Scanning stays paused on first load only.
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
    const first = !shownRef.current;
    shownRef.current = true;
    installTree(!first);
  }, [screen, installTree]);

  // The first press on the Start_Screen resumes the engine; that moves on to Home.
  // Back inside the Call_Dialog closes it (the engine restores focus to Video call).
  useEffect(() => {
    return engine.onEvent((e) => {
      if (e.type === 'resume' && screenRef.current === 'start') goTo('home');
      if (e.type === 'back' && dialogOpenRef.current) {
        dialogOpenRef.current = false;
        setCallDialogOpen(false);
      }
    });
  }, [engine, goTo]);

  // Keep the highlighted group or item in view. Smooth, unless the user prefers less motion.
  useEffect(() => {
    return engine.onEvent((e) => {
      if (e.type !== 'highlight') return;
      const tree = engine.getTree();
      if (!tree) return;
      const group = tree.groups.find((g) => g.id === e.targetId);
      const item = group ? null : tree.groups.flatMap((g) => g.items).find((i) => i.id === e.targetId);
      const el = group ? group.element : item?.element;
      if (el && typeof el.scrollIntoView === 'function') {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        el.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      }
    });
  }, [engine]);

  // The dialog is on screen: hand it the scan focus and record what it says.
  useLayoutEffect(() => {
    if (!callDialogOpen || !dialogRef.current) return;
    try {
      engine.openDialog(buildDialogSpec(dialogRef.current));
      appEventLog.record(callInfo.callLink ? callQuestion(callInfo.contactName) : NO_CALL_LINK_TEXT);
    } catch (err) {
      console.error('Family Phone: the call dialog could not be set up.', err);
      dialogOpenRef.current = false;
      setCallDialogOpen(false);
    }
  }, [callDialogOpen, engine, callInfo]);

  const openCallDialog = () => {
    const s = loadSettings();
    setCallInfo({ contactName: s.contactName, callLink: s.callLink });
    dialogOpenRef.current = true;
    setCallDialogOpen(true);
  };

  const closeCallDialog = () => {
    dialogOpenRef.current = false;
    engine.closeDialog();
    setCallDialogOpen(false);
  };

  const callNow = () => {
    dialogOpenRef.current = false;
    setCallDialogOpen(false);
    goTo('call-screen');
  };

  if (screen === 'start') {
    const items: ScanItemView[] = [{ id: 'start', label: START_TEXT, onSelect: goHome }];
    return (
      <ScreenShell screen="start" engine={engine} contentRef={contentRef}>
        <h1>Family Phone</h1>
        <p className="start-who">{START_WHO_FOR_TEXT}</p>
        <p className="start-note">{START_NOTE_TEXT}</p>
        <ScanGroupView id="main" items={items} />
      </ScreenShell>
    );
  }

  if (screen === 'home') {
    const actions: ScanItemView[] = [
      { id: 'call', label: 'Video call family', icon: '📹', onSelect: openCallDialog },
      { id: 'music', label: 'Calm music', icon: '🎵', onSelect: () => goTo('music') },
      { id: 'emergency', label: 'Emergency contact', icon: '🆘', onSelect: () => goTo('emergency') },
    ];
    const settings: ScanItemView[] = [
      { id: 'settings', label: 'Settings', onSelect: () => goTo('settings') },
    ];
    return (
      <>
        <ScreenShell screen="home" engine={engine} contentRef={contentRef} hideSwitchArea={callDialogOpen}>
          <h1>Family Phone</h1>
          <p className="how-it-works">{FAMILY_PHONE_HOW_IT_WORKS_LINE}</p>
          <ScanGroupView id="actions" items={actions} tiles />
          <ScanGroupView id="settings" items={settings} />
          <p>Family Phone is a communication aid prototype.</p>
        </ScreenShell>
        {callDialogOpen ? (
          <CallDialog
            engine={engine}
            dialogRef={dialogRef}
            contactName={callInfo.contactName}
            hasLink={callInfo.callLink !== ''}
            onCallNow={callNow}
            onClose={closeCallDialog}
          />
        ) : null}
      </>
    );
  }

  if (screen === 'call-screen') {
    return (
      <ScreenShell screen={screen} engine={engine} contentRef={contentRef}>
        <CallScreen contactName={callInfo.contactName} callLink={callInfo.callLink} goHome={goHome} />
      </ScreenShell>
    );
  }

  if (screen === 'music') {
    return (
      <ScreenShell screen={screen} engine={engine} contentRef={contentRef}>
        <MusicScreen goHome={goHome} />
      </ScreenShell>
    );
  }

  if (screen === 'emergency') {
    return (
      <ScreenShell screen={screen} engine={engine} contentRef={contentRef}>
        <EmergencyScreen goHome={goHome} />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell screen={screen} engine={engine} contentRef={contentRef}>
      <SettingsScreen
        engine={engine}
        goHome={goHome}
        onSwitchKeyChange={onSwitchKeyChange}
        onPauseScanning={() => installTree(false)}
      />
    </ScreenShell>
  );
}
