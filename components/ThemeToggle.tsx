'use client';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

export const THEME_KEY = 'clash-ref:theme';
type Mode = 'system' | 'light' | 'dark';
const NEXT: Record<Mode, Mode> = { system: 'light', light: 'dark', dark: 'system' };
const LABEL: Record<Mode, string> = { system: 'Theme: follows phone', light: 'Theme: light', dark: 'Theme: dark' };

/** Runs before first paint (inlined in <head>) so a forced theme never flashes the other one. */
export const themeScript = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

/** Device setting: follow the phone (default), or force light or dark. */
export function ThemeToggle() {
  const [mode, setMode] = useState<Mode>('system');
  useEffect(() => setMode((localStorage.getItem(THEME_KEY) as Mode) || 'system'), []);
  const next = () => {
    const m = NEXT[mode];
    setMode(m);
    if (m === 'system') {
      localStorage.removeItem(THEME_KEY);
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem(THEME_KEY, m);
      document.documentElement.dataset.theme = m;
    }
  };
  const Icon = mode === 'light' ? Sun : mode === 'dark' ? Moon : Monitor;
  return (
    <button onClick={next} aria-label={LABEL[mode]} title={LABEL[mode]}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border bg-card text-muted hover:text-ink">
      <Icon size={16} />
    </button>
  );
}
