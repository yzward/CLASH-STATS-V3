import 'server-only';
import { HttpError } from '../http';
import { fetchRetry } from './retry';
import type { EventData, EventMatch, MatchState, Phase, ReportInput } from '../types';

const BASE = process.env.CHALLONGE_API_BASE ?? 'https://api.challonge.com/v1';

/** Accepts a bare slug, "subdomain-slug", or any challonge.com URL. */
export function parseChallongeId(input: string): string {
  let id = input.trim();
  if (id.includes('challonge.com')) {
    try {
      const url = new URL(id.startsWith('http') ? id : `https://${id}`);
      const parts = url.pathname.split('/').filter(Boolean).filter((p) => !/^[a-z]{2}$/.test(p));
      const host = url.hostname.split('.');
      const sub = host.length > 2 && host[0] !== 'www' ? host[0] : null;
      id = sub ? `${sub}-${parts[0]}` : parts[parts.length - 1];
    } catch {
      id = id.split('challonge.com/').pop()!.split(/[?#]/)[0];
    }
  }
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new HttpError(400, 'Invalid Challonge tournament id');
  return id;
}

export async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = process.env.CHALLONGE_API_KEY;
  if (!key) throw new HttpError(500, 'CHALLONGE_API_KEY is not set');
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetchRetry(`${BASE}/${path}${sep}api_key=${encodeURIComponent(key)}`, {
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
    throw new HttpError(res.status, msg);
  }
  return text ? (JSON.parse(text) as T) : ({} as T);
}

function stageOf(round: number, isGroup: boolean, type: string): string {
  if (isGroup) return `Group Round ${round}`;
  if (type === 'swiss' || type === 'round robin') return `Round ${round}`;
  if (!/double/.test(type)) return `Round ${round}`;
  return round < 0 ? `Lower Bracket R${-round}` : `Upper Bracket R${round}`;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function getChallongeEvent(id: string): Promise<EventData> {
  const data = await call<any>(`tournaments/${id}.json?include_participants=1&include_matches=1`);
  const t = data.tournament;
  // Group-stage matches reference group_player_ids, not participant ids.
  const names = new Map<number, { id: number; name: string }>();
  for (const { participant: p } of t.participants ?? []) {
    const v = { id: p.id, name: p.display_name || p.name || p.username || `#${p.id}` };
    names.set(p.id, v);
    for (const gid of p.group_player_ids ?? []) names.set(gid, v);
  }
  const side = (pid: number | null) => {
    if (pid == null) return null;
    const v = names.get(pid);
    return { id: String(v?.id ?? pid), name: v?.name ?? `#${pid}` };
  };

  const raw = (t.matches ?? []).map(({ match: m }: any) => m);
  const byId = new Map<number, any>(raw.map((m: any) => [m.id, m]));
  const finalRound = Math.max(0, ...raw.filter((m: any) => m.group_id == null).map((m: any) => m.round));
  const elim = /elimination/.test(t.tournament_type ?? '');
  const phaseOf = (m: any): Phase => {
    if (m.group_id != null) return 'group';
    if (!elim || m.round <= 0) return 'bracket';
    if (!/double/.test(t.tournament_type)) return m.round === finalRound ? 'grand_final' : 'bracket';
    // Double elim: the grand final is fed by the losers bracket; the reset is fed twice by the grand final.
    const a = byId.get(m.player1_prereq_match_id), b = byId.get(m.player2_prereq_match_id);
    return (a && a.round < 0) || (b && b.round < 0) || (a && b && a.id === b.id) ? 'grand_final' : 'bracket';
  };

  const matches: EventMatch[] = raw.map((m: any) => ({ m, phase: phaseOf(m) })).map(({ m, phase }: { m: any; phase: Phase }) => ({
    id: String(m.id),
    identifier: m.identifier ?? '',
    round: m.round,
    stage: phase === 'grand_final' ? (/double/.test(t.tournament_type) ? 'Grand Final' : 'Final') : stageOf(m.round, m.group_id != null, t.tournament_type),
    phase,
    order: m.suggested_play_order ?? null,
    state: m.state as MatchState,
    underway: Boolean(m.underway_at),
    p1: side(m.player1_id),
    p2: side(m.player2_id),
    winnerSide: m.winner_id == null ? null : m.winner_id === m.player1_id ? 1 : 2,
    scores: m.scores_csv ?? '',
    startedAt: m.underway_at ?? m.started_at ?? null,
    completedAt: m.completed_at ?? null,
  }));

  return {
    key: id,
    source: 'challonge',
    sourceId: id,
    name: t.name,
    type: t.tournament_type,
    state: t.state,
    canClaim: true,
    canReopen: true,
    rules: { pointCap: null, setsToWin: null },
    matches,
    fetchedAt: new Date().toISOString(),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const m = (t: string, mid: string, rest = '') => `tournaments/${t}/matches/${mid}${rest}.json`;

export const challonge = {
  claim: (t: string, mid: string) => call(m(t, mid, '/mark_as_underway'), { method: 'POST' }),
  release: (t: string, mid: string) => call(m(t, mid, '/unmark_as_underway'), { method: 'POST' }),
  reopen: (t: string, mid: string) => call(m(t, mid, '/reopen'), { method: 'POST' }),
  report: (t: string, mid: string, match: EventMatch, r: ReportInput) =>
    call(m(t, mid), {
      method: 'PUT',
      body: { match: { scores_csv: r.csv, winner_id: Number(r.winner === 1 ? match.p1!.id : match.p2!.id) } },
    }),
};
