'use client';
import type { MatchRules, ScoreEvent } from './scoring';

/** Every match scored on this device, online or offline. Lives in localStorage so it survives no wifi and refreshes. */
export interface LocalMatch {
  localId: string;
  mode: 'online' | 'offline';
  eventKey?: string;
  eventName?: string;
  matchId?: string;
  label: string;
  p1Name: string;
  p2Name: string;
  refName: string;
  rules: MatchRules;
  events: ScoreEvent[];
  redo: ScoreEvent[];
  swapped: boolean;
  startedAt: string;
  finishedAt: string | null;
  /** Result sent to Challonge / Clash Engine. */
  pushed: boolean;
  /** Stats written to CSP. */
  statsSaved: boolean;
  note?: string;
  /** The ref's own note on the match (replays, broken parts…). Goes into the Excel export. */
  refNote?: string;
  /** Automatic resend attempts for an online result that failed to send. */
  tries?: number;
  /** Player sign-off on the result, when the device has it turned on. */
  signOff?: SignOff;
}

/** off: ref submits. players: both players accept on the device first. admin: stats wait for an organiser to accept. */
export type SignOffMode = 'off' | 'players' | 'admin';
export interface SignOff { mode: SignOffMode; p1?: boolean; p2?: boolean }

const SIGNOFF_KEY = 'clash-ref:signoff';
export const getSignOffMode = (): SignOffMode =>
  (typeof window !== 'undefined' && (localStorage.getItem(SIGNOFF_KEY) as SignOffMode)) || 'off';
export const setSignOffMode = (m: SignOffMode) => localStorage.setItem(SIGNOFF_KEY, m);

const KEY = 'clash-ref:log';
const listeners = new Set<() => void>();

export function allMatches(): LocalMatch[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

function write(list: LocalMatch[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  listeners.forEach((l) => l());
}

export const getMatch = (id: string) => allMatches().find((m) => m.localId === id) ?? null;

export function putMatch(m: LocalMatch) {
  const list = allMatches();
  const i = list.findIndex((x) => x.localId === m.localId);
  if (i >= 0) list[i] = m;
  else list.unshift(m);
  write(list);
}

export function removeMatch(id: string) {
  write(allMatches().filter((m) => m.localId !== id));
}

export function onStoreChange(fn: () => void) {
  listeners.add(fn);
  const storage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', storage);
  };
}

export const onlineId = (eventKey: string, matchId: string) => `${eventKey}|${matchId}`;

export const getRefName = () => (typeof window === 'undefined' ? '' : localStorage.getItem('clash-ref:name') ?? '');
export const setRefName = (n: string) => localStorage.setItem('clash-ref:name', n);

export const DEFAULT_RULES: MatchRules = { pointCap: 5, setsToWin: 1 };

export function getDeviceRules(scope = 'default'): MatchRules {
  try {
    return { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem(`clash-ref:rules:${scope}`) ?? '{}') };
  } catch {
    return DEFAULT_RULES;
  }
}
export const saveDeviceRules = (scope: string, r: MatchRules) =>
  localStorage.setItem(`clash-ref:rules:${scope}`, JSON.stringify(r));

/** Player names this device has seen: from the database (last sync), event boards and matches scored here. */
const NAMES = 'clash-ref:players';
export function getKnownNames(): string[] {
  try {
    const saved: string[] = JSON.parse(localStorage.getItem(NAMES) ?? '[]');
    const local = allMatches().flatMap((m) => [m.p1Name, m.p2Name]);
    return [...new Set([...saved, ...local].map((n) => n.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}
export function addKnownNames(names: (string | null | undefined)[]) {
  if (typeof window === 'undefined') return;
  try {
    const saved: string[] = JSON.parse(localStorage.getItem(NAMES) ?? '[]');
    const next = [...new Set([...saved, ...names.map((n) => n?.trim()).filter((n): n is string => !!n && n !== 'TBD')])];
    localStorage.setItem(NAMES, JSON.stringify(next.slice(-3000)));
  } catch {}
}
/** Refresh the database list when online. Quiet on failure: the cached list still works offline. */
export async function refreshKnownNames() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const r = await fetch('/api/players');
    if (!r.ok) return;
    const { names } = (await r.json()) as { names: string[] };
    addKnownNames(names);
    localStorage.setItem(`${NAMES}:at`, new Date().toISOString());
  } catch {}
}
