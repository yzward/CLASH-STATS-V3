import 'server-only';
import { HttpError } from '../http';
import { fetchRetry } from './retry';
import type { EventData, EventMatch, MatchState, Phase, ReportInput } from '../types';

const BASE = (process.env.BRACKET_ENGINE_URL ?? process.env.ENGINE_URL ?? 'https://bracket.clash.co.nz').replace(/\/$/, '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseEngineId(input: string): string {
  const m = input.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (!m || !UUID.test(m[0])) throw new HttpError(400, 'Invalid Clash Engine bracket id');
  return m[0].toLowerCase();
}

async function call<T>(path: string, init: { method?: string; body?: unknown; actor?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
  if (init.method && init.method !== 'GET') {
    const key = process.env.BRACKET_ENGINE_API_KEY ?? process.env.ENGINE_API_KEY;
    if (!key) throw new HttpError(500, 'BRACKET_ENGINE_API_KEY is not set');
    headers['x-api-key'] = key;
    if (init.actor) headers['x-actor-id'] = init.actor;
  }
  const res = await fetchRetry(`${BASE}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  }, { retryOn: [409, 429, 502, 503, 504] }); // 409 = another result saved at the same moment
  const text = await res.text();
  let j: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { j = text ? JSON.parse(text) : {}; } catch {}
  if (!res.ok) throw new HttpError(res.status, j.error ?? j.message ?? `Clash Engine ${res.status}`);
  return j as T;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function raw(id: string) {
  return call<{ tournament: any; participants: any[]; matches: any[] }>(`/api/brackets/${id}`);
}

export async function getEngineEvent(id: string): Promise<EventData> {
  const { tournament: t, participants, matches } = await raw(id);
  const byId = new Map(participants.map((p) => [p.id, p]));
  const side = (pid: string | null) => {
    if (!pid) return null;
    const p = byId.get(pid);
    return { id: pid, name: p?.display_name ?? 'Unknown', playerId: p?.player_id ?? null };
  };

  const out: EventMatch[] = matches
    .filter((m) => m.status !== 'bye')
    .map((m) => {
      const both = Boolean(m.player1_id && m.player2_id);
      const state: MatchState = m.status === 'complete' ? 'complete' : both ? 'open' : 'pending';
      const stage = m.stage ? `${m.stage} R${m.round}` : `Round ${m.round}`;
      return {
        id: m.id,
        identifier: m.station ? `T${m.station}` : String(m.match_number ?? ''),
        round: m.round,
        stage,
        // Engine brackets carry their own rules, so this only labels the match.
        phase: (/swiss|group|robin/i.test(m.stage ?? '') ? 'group' : 'bracket') as Phase,
        order: m.match_number ?? null,
        state,
        underway: m.status === 'in_progress',
        p1: side(m.player1_id),
        p2: side(m.player2_id),
        winnerSide: !m.winner_id ? null : m.winner_id === m.player1_id ? 1 : 2,
        scores: m.status === 'complete' ? `${m.player1_score ?? 0}-${m.player2_score ?? 0}` : '',
        startedAt: null,
        completedAt: m.entered_at ?? null,
      };
    });

  return {
    key: `e:${id}`,
    source: 'engine',
    sourceId: id,
    name: t.name ?? 'Clash Engine bracket',
    type: t.format ?? '',
    state: t.status ?? '',
    // The engine has no "underway" lock and reopening is admin-only in its own UI.
    canClaim: false,
    canReopen: false,
    rules: { pointCap: t.points_cap ?? null, setsToWin: t.best_of ? Math.ceil(t.best_of / 2) : null },
    matches: out,
    fetchedAt: new Date().toISOString(),
  };
}

export async function reportEngine(id: string, match: EventMatch, r: ReportInput, actor: string) {
  const { tournament: t } = await raw(id);
  const winnerId = r.winner === 1 ? match.p1!.id : match.p2!.id;
  if (t.engine_version === 'core') {
    const sets1 = r.setsToWin === 1 ? (r.winner === 1 ? 1 : 0) : r.score1;
    const sets2 = r.setsToWin === 1 ? (r.winner === 2 ? 1 : 0) : r.score2;
    return call(`/api/brackets/${id}/core/result`, {
      method: 'POST',
      actor,
      body: {
        matchId: match.id,
        winnerId,
        setsToWin: r.setsToWin,
        players: [
          { participantId: match.p1!.id, sets: sets1, points: r.points1 },
          { participantId: match.p2!.id, sets: sets2, points: r.points2 },
        ],
      },
    });
  }
  return call(`/api/brackets/${id}/result`, {
    method: 'POST',
    actor,
    body: { matchId: match.id, winnerId, player1Score: r.score1, player2Score: r.score2 },
  });
}
/* eslint-enable @typescript-eslint/no-explicit-any */
