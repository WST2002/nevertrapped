import { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ScanEngine } from '@nevertrapped/scan-core';
import './styles.css';
import { App } from './App';
import { installFamilyPhoneHook } from './hook';
import { loadSettings } from './settings/settingsStore';

/** Press_Budget: the most presses any control may need. */
const PRESS_BUDGET = 12;

function createEngine(switchKey: ' ' | 'Enter', scanSpeedMs: number): ScanEngine {
  const next = new ScanEngine({ scanSpeedMs, switchKey, budget: PRESS_BUDGET });
  next.start();
  installFamilyPhoneHook(next);
  return next;
}

// One engine at a time. It is replaced only when the Switch_Key changes,
// because the engine reads its key once, when it starts.
const settings = loadSettings();
export let engine = createEngine(settings.switchKey, settings.scanSpeedMs);

function Root() {
  const [current, setCurrent] = useState(engine);
  const onSwitchKeyChange = useCallback((key: ' ' | 'Enter') => {
    const saved = loadSettings();
    const old = engine;
    engine = createEngine(key, saved.scanSpeedMs);
    setCurrent(engine);
    old.destroy();
  }, []);
  return <App engine={current} onSwitchKeyChange={onSwitchKeyChange} />;
}

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<Root />);
}
