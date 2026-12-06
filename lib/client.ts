'use client';
import type { EventData, EventMatch, Hold, Phase } from './types';
import type { StageRules } from './phase';
import type { MatchRules, ScoreEvent } from './scoring';
import { addKnownNames, type SignOff, type SignOffMode } from './store';

async function json<T>(res: Response): Promise<T> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? `Error ${res.status}`);
  return j as T;
}

/** The board: the bracket plus who has each match. */
export type Board = Omit<EventData, 'rules'> & {
  /** Always filled in by the server: the event's own rules. */
  rules: MatchRules;
  holds: Record<string, Hold>;
  me: string;
  canAssign: boolean;
  rulesFrom: 'bracket' | 'event' | 'default';
  stageRules: StageRules;
  signOff: SignOffMode;
  /** False until tournaments.ref_settings exists (stage rules + sign-off can't be saved). */
  canSaveSettings: boolean;
};

/** Event rules (no phase), one stage's rules (phase), clear a stage (phase + clear), or who accepts results. */
export const saveEventSettings = (key: string, body: Partial<MatchRules> & { phase?: Phase; clear?: true; signOff?: SignOffMode }) =>
  fetch(`/api/t/${encodeURIComponent(key)}/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => json<{ ok: true }>(r));

export const fetchEvent = (key: string) =>
  fetch(`/api/t/${encodeURIComponent(key)}`, { cache: 'no-store' })
    .then((r) => json<Board>(r))
    .then((ev) => {
      addKnownNames(ev.matches.flatMap((m) => [m.p1?.name, m.p2?.name]));
      return ev;
    });

/** `expect` (organisers): the holder they were shown, to take over or free someone else's match. */
export const matchAction = (key: string, mid: string, action: 'claim' | 'release' | 'reopen', expect?: string) =>
  fetch(`/api/t/${encodeURIComponent(key)}/m/${encodeURIComponent(mid)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, expect }),
  }).then((r) => json<{ ok: true }>(r));

export type AssignRef = { holder: string; name: string; kind: 'ref' | 'remote' | 'temp' };
export const fetchRefs = () => fetch('/api/refs', { cache: 'no-store' }).then((r) => json<{ refs: AssignRef[] }>(r));

export type AssignResult = { matchId: string; ok: boolean; reason?: string; error?: string; holder?: string | null; holder_name?: string | null };
export const assignRefs = (key: string, items: { matchId: string; holder: string | null; name: string; expect: string }[]) =>
  fetch(`/api/t/${encodeURIComponent(key)}/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  }).then((r) => json<{ results: AssignResult[] }>(r));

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
