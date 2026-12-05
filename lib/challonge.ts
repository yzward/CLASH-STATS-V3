import 'server-only';
import type { EventData, EventMatch, MatchState } from './types';

const BASE = process.env.CHALLONGE_API_BASE ?? 'https://api.challonge.com/v1';

export class ChallongeError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Accepts a bare slug, "subdomain-slug", or any challonge.com URL. */
export function parseTournamentId(input: string): string {
  let id = decodeURIComponent(input).trim();
  if (id.includes('challonge.com')) {
    try {
      const url = new URL(id.startsWith('http') ? id : `https://${id}`);
      const parts = url.pathname.replace(/^\/|\/$/g, '').split('/').filter(Boolean);
      const host = url.hostname.split('.');
      const sub = host.length > 2 && host[0] !== 'www' ? host[0] : null;
      // Strip locale prefixes like /en/ or /de/
      const path = parts.filter((p) => !/^[a-z]{2}$/.test(p));
      id = sub ? `${sub}-${path[0]}` : path[path.length - 1];
    } catch {
      id = id.split('challonge.com/').pop()!.split(/[?#]/)[0];
    }
  }
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new ChallongeError(400, 'Invalid tournament id');
  return id;
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = process.env.CHALLONGE_API_KEY;
  if (!key) throw new ChallongeError(500, 'CHALLONGE_API_KEY is not set');
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${BASE}/${path}${sep}api_key=${encodeURIComponent(key)}`, {
    method: init.method ?? 'GET',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = `Challonge ${res.status}`;
    try {
      const j = JSON.parse(text);
      if (Array.isArray(j.errors)) msg = j.errors.join(', ');
    } catch {}
    throw new ChallongeError(res.status, msg);
  }
  return text ? (JSON.parse(text) as T) : ({} as T);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function getEvent(id: string): Promise<EventData> {
  const data = await call<any>(`tournaments/${id}.json?include_participants=1&include_matches=1`);
  const t = data.tournament;

  // Group-stage matches reference group_player_ids, not participant ids.
  const names = new Map<number, string>();
  for (const { participant: p } of t.participants ?? []) {
    const name = p.display_name || p.name || p.username || `#${p.id}`;
    names.set(p.id, name);
    for (const gid of p.group_player_ids ?? []) names.set(gid, name);
  }
  const player = (pid: number | null) =>
    pid == null ? null : { id: pid, name: names.get(pid) ?? `#${pid}` };

  const matches: EventMatch[] = (t.matches ?? []).map(({ match: m }: any) => ({
    id: m.id,
    identifier: m.identifier ?? '',
    round: m.round,
    order: m.suggested_play_order ?? null,
    state: m.state as MatchState,
    underway: Boolean(m.underway_at),
    p1: player(m.player1_id),
    p2: player(m.player2_id),
    winnerId: m.winner_id ?? null,
    scores: m.scores_csv ?? '',
    isGroup: m.group_id != null,
  }));

  return {
    id,
    name: t.name,
    type: t.tournament_type,
    state: t.state,
    matches,
    fetchedAt: new Date().toISOString(),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const markUnderway = (t: string, m: number) =>
  call(`tournaments/${t}/matches/${m}/mark_as_underway.json`, { method: 'POST' });

export const unmarkUnderway = (t: string, m: number) =>
  call(`tournaments/${t}/matches/${m}/unmark_as_underway.json`, { method: 'POST' });

export const reopenMatch = (t: string, m: number) =>
  call(`tournaments/${t}/matches/${m}/reopen.json`, { method: 'POST' });

export const reportMatch = (t: string, m: number, scoresCsv: string, winnerId: number) =>
  call(`tournaments/${t}/matches/${m}.json`, {
    method: 'PUT',
    body: { match: { scores_csv: scoresCsv, winner_id: winnerId } },
  });
