'use client';
import type { EventData, EventMatch } from './types';
import type { MatchRules, ScoreEvent } from './scoring';
import { addKnownNames, type SignOff } from './store';

async function json<T>(res: Response): Promise<T> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
  return j as T;
}

export const fetchEvent = (key: string) =>
  fetch(`/api/t/${encodeURIComponent(key)}`, { cache: 'no-store' })
    .then((r) => json<EventData>(r))
    .then((ev) => {
      addKnownNames(ev.matches.flatMap((m) => [m.p1?.name, m.p2?.name]));
      return ev;
    });

export const matchAction = (key: string, mid: string, action: 'claim' | 'release' | 'reopen') =>
  fetch(`/api/t/${encodeURIComponent(key)}/m/${encodeURIComponent(mid)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  }).then((r) => json<{ ok: true }>(r));

export interface SubmitResult {
  ok: true;
  csv: string;
  stats: { status: 'saved' | 'held' | 'already_saved' | 'needs_sync'; matchId?: string; reason?: string };
}

export const submitMatch = (key: string, mid: string, body: { events: ScoreEvent[]; rules: MatchRules; startedAt: string; signOff?: SignOff }) =>
  fetch(`/api/t/${encodeURIComponent(key)}/m/${encodeURIComponent(mid)}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => json<SubmitResult>(r));

export function postJson<T>(url: string, body: unknown) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) =>
    json<T>(r),
  );
}

export const roundLabel = (m: EventMatch) => m.stage;
