import 'server-only';
import { HttpError } from './http';
import { SHORT, POINTS, reportFor, withSets, type MatchRules, type ScoreEvent } from './scoring';
import { adminClient } from './supabase/server';
import type { EventData, EventMatch } from './types';

export interface StatsInput {
  ev: EventData | null;
  match: EventMatch | null;
  /** CSP players.id for the scorer's left/right player 1 and 2. */
  p1PlayerId: string;
  p2PlayerId: string;
  refPlayerId: string | null;
  rules: MatchRules;
  events: ScoreEvent[];
  playedAt: string;
  reportedToSource: boolean;
  /**
   * Clash Ref holds every result for post-event approval (status 'logged', which CSP stats ignore).
   * The string is a flag for the approver ('' = nothing unusual). Undefined saves straight to stats.
   */
  hold?: string;
}

export type StatsResult = { status: 'saved' | 'held' | 'already_saved'; matchId: string };

export const HELD_NOTE = 'Clash Ref · awaiting approval';

/** CSP tournaments row linked to this Challonge event / engine bracket, if any. */
export async function tournamentFor(ev: EventData | null): Promise<string | null> {
  if (!ev) return null;
  const db = adminClient();
  if (ev.source === 'engine') {
    const { data } = await db.from('bracket_tournaments').select('tournament_id').eq('id', ev.sourceId).maybeSingle();
    return data?.tournament_id ?? null;
  }
  // challonge_id has been stored as a slug or a full URL over time.
  const { data } = await db
    .from('tournaments')
    .select('id, challonge_id')
    .is('deleted_at', null)
    .ilike('challonge_id', `%${ev.sourceId}%`);
  const hit = (data ?? []).find((t) => {
    const c = String(t.challonge_id).replace(/\/$/, '');
    return c === ev.sourceId || c.split('/').filter(Boolean).pop() === ev.sourceId;
  });
  return hit?.id ?? null;
}

/**
 * Writes one finished match into the existing CSP stats tables (matches, match_players, finish_events),
 * the same rows CSP's own scorer produces. Idempotent: a match that already has finish events is left alone.
 */
export async function saveStats(input: StatsInput): Promise<StatsResult> {
  const r = reportFor(input.events, input.rules);
  if (!r) throw new HttpError(400, 'Match is not finished');
  if (input.p1PlayerId === input.p2PlayerId) throw new HttpError(400, 'Both players are the same person');
  const db = adminClient();
  const tournamentId = await tournamentFor(input.ev);
  const { ev, match } = input;

  // Find an existing CSP row for this bracket match (CSP's own Challonge sync may have created it).
  let existing: { id: string; status: string | null } | null = null;
  if (match && ev?.source === 'challonge') {
    let q = db.from('matches').select('id, status').eq('challonge_match_id', match.id);
    q = tournamentId ? q.eq('tournament_id', tournamentId) : q.is('tournament_id', null);
    existing = (await q.maybeSingle()).data;
  } else if (match && ev?.source === 'engine') {
    existing = (await db.from('matches').select('id, status').eq('bracket_match_id', match.id).maybeSingle()).data;
  }
  if (existing) {
    const { count } = await db.from('finish_events').select('id', { count: 'exact', head: true }).eq('match_id', existing.id);
    if ((count ?? 0) > 0) return { status: 'already_saved', matchId: existing.id };
  }

  const winnerId = r.winner === 1 ? input.p1PlayerId : input.p2PlayerId;
  const t = r.tally;
  const row = {
    tournament_id: tournamentId,
    status: input.hold != null ? 'logged' : 'submitted',
    ref_id: input.refPlayerId,
    stage: match?.stage ?? null,
    winner_id: winnerId,
    played_at: input.playedAt,
    score1: r.points1,
    score2: r.points2,
    sets_won1: t.sets1,
    sets_won2: t.sets2,
    current_set: t.setScores.length,
    point_cap: input.rules.pointCap,
    sets_to_win: input.rules.setsToWin,
    // was:<status> lets a decline put a row CSP created back how it was; rows without it were created here.
    notes: input.hold != null ? `${HELD_NOTE}${input.hold ? ` · ${input.hold}` : ''}${existing ? ` · was:${existing.status ?? 'pending'}` : ''}` : 'Clash Ref',
    ...(ev?.source === 'challonge' && match
      ? {
          challonge_match_id: match.id,
          challonge_round: match.round,
          challonge_scores: r.csv,
          challonge_player1_id: match.p1?.id ?? null,
          challonge_player2_id: match.p2?.id ?? null,
          challonge_winner_id: r.winner === 1 ? match.p1?.id : match.p2?.id,
          challonge_state: input.reportedToSource ? 'complete' : match.state,
          challonge_reported_at: input.reportedToSource ? new Date().toISOString() : null,
        }
      : {}),
    ...(ev?.source === 'engine' && match ? { bracket_match_id: match.id } : {}),
  };

  let matchId: string;
  if (existing) {
    const { error } = await db.from('matches').update(row).eq('id', existing.id);
    if (error) throw new HttpError(500, error.message);
    matchId = existing.id;
  } else {
    const { data, error } = await db.from('matches').insert(row).select('id').single();
    if (error?.code === '23505' && match && ev) {
      // Another device created this bracket match's row a moment ago (CSP has a unique index per bracket match):
      // treat it as the existing row instead of failing.
      const col = ev.source === 'engine' ? 'bracket_match_id' : 'challonge_match_id';
      let q = db.from('matches').select('id, status').eq(col, match.id);
      if (ev.source === 'challonge') q = tournamentId ? q.eq('tournament_id', tournamentId) : q.is('tournament_id', null);
      const { data: other } = await q.maybeSingle();
      if (!other) throw new HttpError(409, 'Saved by another device, try again');
      const { count } = await db.from('finish_events').select('id', { count: 'exact', head: true }).eq('match_id', other.id);
      if ((count ?? 0) > 0) return { status: 'already_saved', matchId: other.id };
      const up = await db.from('matches').update(row).eq('id', other.id);
      if (up.error) throw new HttpError(500, up.error.message);
      matchId = other.id;
    } else if (error) throw new HttpError(500, error.message);
    else matchId = data.id;
    // Two devices (or a retry) can save the same bracket match at the same moment. Keep exactly one row:
    // every writer looks at all rows for this match and only the lowest id survives.
    if (match && ev) {
      const col = ev.source === 'engine' ? 'bracket_match_id' : 'challonge_match_id';
      let q = db.from('matches').select('id').eq(col, match.id);
      if (ev.source === 'challonge') q = tournamentId ? q.eq('tournament_id', tournamentId) : q.is('tournament_id', null);
      const { data: twins } = await q;
      const keep = (twins ?? []).map((t) => t.id).sort()[0];
      if (keep && keep !== matchId) {
        await db.from('matches').delete().eq('id', matchId);
        return { status: 'already_saved', matchId: keep };
      }
    }
  }

  const players = [
    { match_id: matchId, player_id: input.p1PlayerId, sets_won: t.sets1, total_points: r.points1, winner: r.winner === 1,
      bracket_participant_id: ev?.source === 'engine' ? match?.p1?.id ?? null : null },
    { match_id: matchId, player_id: input.p2PlayerId, sets_won: t.sets2, total_points: r.points2, winner: r.winner === 2,
      bracket_participant_id: ev?.source === 'engine' ? match?.p2?.id ?? null : null },
  ];
  const mp = await db.from('match_players').upsert(players, { onConflict: 'match_id,player_id' });
  if (mp.error) throw new HttpError(500, mp.error.message);

  // scorer_player_id is the player who scored the finish, or who committed the warning/penalty.
  const finishes = withSets(input.events, input.rules).map((e) => ({
    match_id: matchId,
    scorer_player_id: e.player === 1 ? input.p1PlayerId : input.p2PlayerId,
    finish_type: SHORT[e.type],
    points: POINTS[e.type],
    set_number: e.set,
    created_at: new Date(e.at).toISOString(),
  }));
  if (finishes.length) {
    const fe = await db.from('finish_events').insert(finishes).select('id');
    if (fe.error) throw new HttpError(500, fe.error.message);
    // Same race on an existing CSP row: if another writer added finishes too, the set holding the lowest id wins.
    const mine = (fe.data ?? []).map((x) => x.id);
    const { data: all } = await db.from('finish_events').select('id').eq('match_id', matchId);
    if ((all?.length ?? 0) > mine.length) {
      const lowest = (all ?? []).map((x) => x.id).sort()[0];
      if (!mine.includes(lowest)) {
        await db.from('finish_events').delete().in('id', mine);
        return { status: 'already_saved', matchId };
      }
    }
  }
  return { status: input.hold != null ? 'held' : 'saved', matchId };
}

/** Names → CSP player ids for one event: engine gives them directly; Challonge goes via the linked tournament's entrants. */
export async function rosterFor(ev: EventData | null): Promise<{ id: string; name: string; aliases: string[] }[]> {
  const db = adminClient();
  const tournamentId = await tournamentFor(ev);
  if (tournamentId) {
    const { data } = await db
      .from('tournament_entrants')
      .select('player_id, display_name, players!tournament_entrants_player_id_fkey(display_name, username, discord_username)')
      .eq('tournament_id', tournamentId);
    const rows = (data ?? []).filter((r) => r.player_id);
    if (rows.length) {
      return rows.map((r) => {
        const p = (Array.isArray(r.players) ? r.players[0] : r.players) as
          | { display_name?: string; username?: string; discord_username?: string }
          | null;
        const names = [r.display_name, p?.display_name, p?.username, p?.discord_username].filter(Boolean) as string[];
        return { id: r.player_id as string, name: names[0] ?? 'Unknown', aliases: [...new Set(names)] };
      });
    }
  }
  // No linked tournament (casual/offline event): fall back to every active player.
  const { data } = await db
    .from('players')
    .select('id, display_name, username, discord_username')
    .is('deleted_at', null)
    .eq('archived', false)
    .limit(2000);
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.display_name,
    aliases: [...new Set([p.display_name, p.username, p.discord_username].filter(Boolean) as string[])],
  }));
}

export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

/** Exact (normalised) name match against the roster; null if none or ambiguous. */
export function exactPlayer(name: string, roster: Awaited<ReturnType<typeof rosterFor>>): string | null {
  const n = norm(name);
  const hits = roster.filter((r) => r.aliases.some((a) => norm(a) === n));
  return hits.length === 1 ? hits[0].id : null;
}
