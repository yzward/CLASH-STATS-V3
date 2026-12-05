'use client';
import type { EventData, EventMatch, ReportAction } from './types';
import type { MatchRules, ScoreEvent } from './scoring';

const PIN_KEY = 'clash-ref:pin';

export const getPin = () => (typeof window === 'undefined' ? '' : localStorage.getItem(PIN_KEY) ?? '');
export const setPin = (pin: string) => localStorage.setItem(PIN_KEY, pin);
export const clearPin = () => localStorage.removeItem(PIN_KEY);

export async function checkPin(pin: string): Promise<boolean> {
  const res = await fetch('/api/pin', { method: 'POST', headers: { 'x-event-pin': pin } });
  return res.ok;
}

export async function fetchEvent(id: string): Promise<EventData> {
  const res = await fetch(`/api/t/${encodeURIComponent(id)}`, { cache: 'no-store' });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
  return j;
}

export async function matchAction(id: string, mid: number, body: ReportAction): Promise<void> {
  const res = await fetch(`/api/t/${encodeURIComponent(id)}/m/${mid}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-event-pin': getPin() },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    if (res.status === 401) clearPin();
    throw new Error(j.error ?? `Error ${res.status}`);
  }
}

export const DEFAULT_RULES: MatchRules = { pointCap: 4, setsToWin: 1 };

export function getRules(eventId: string): MatchRules {
  try {
    return { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem(`clash-ref:rules:${eventId}`) ?? '{}') };
  } catch {
    return DEFAULT_RULES;
  }
}
export const saveRules = (eventId: string, r: MatchRules) =>
  localStorage.setItem(`clash-ref:rules:${eventId}`, JSON.stringify(r));

export interface SavedMatch {
  events: ScoreEvent[];
  redo: ScoreEvent[];
  rules: MatchRules;
  swapped: boolean;
}
const matchKey = (eventId: string, mid: number) => `clash-ref:match:${eventId}:${mid}`;
export function loadMatch(eventId: string, mid: number): SavedMatch | null {
  try {
    const raw = localStorage.getItem(matchKey(eventId, mid));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export const saveMatch = (eventId: string, mid: number, m: SavedMatch) =>
  localStorage.setItem(matchKey(eventId, mid), JSON.stringify(m));
export const clearMatch = (eventId: string, mid: number) => localStorage.removeItem(matchKey(eventId, mid));

export function roundLabel(m: EventMatch): string {
  if (m.isGroup) return `Group R${m.round}`;
  if (m.round < 0) return `Losers R${-m.round}`;
  return `R${m.round}`;
}
