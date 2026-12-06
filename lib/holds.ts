import 'server-only';
import type { Ref } from './auth';
import { HttpError } from './http';
import { tournamentFor } from './stats';
import { adminClient } from './supabase/server';
import type { EventData, EventMatch, Hold } from './types';

/**
 * Grab / release / assign, done by the clash_ref_hold() database function so one ref always wins,
 * however many tap at once. Same model CSP V2 uses (matches.ref_id + status 'grabbed'), so holds show in
 * CSP's referee and ops pages too. Temp refs have no CSP player, so they're kept in the match note.
 */
export const holderKey = (ref: Ref) => (ref.playerId ? `p:${ref.playerId}` : `t:${ref.passId}`);

export type HoldResult = {
  ok: boolean;
  reason?: 'held' | 'changed' | 'done' | 'no_event';
  holder?: string | null;
  holder_name?: string | null;
  assigned?: boolean;
  status?: string;
};

export async function hold(
  action: 'grab' | 'release' | 'assign',
  ev: EventData,
  match: EventMatch,
  actor: string,
  opts: { holder?: string | null; name?: string; expect?: string | null } = {},
): Promise<HoldResult> {
  const tournamentId = await tournamentFor(ev);
  const { data, error } = await adminClient().rpc('clash_ref_hold', {
    p_action: action,
    p_tournament: tournamentId,
    p_challonge_match: ev.source === 'challonge' ? match.id : null,
    p_bracket_match: ev.source === 'engine' ? match.id : null,
    p_actor: actor,
    p_holder: action === 'grab' ? actor : opts.holder ?? null,
    p_holder_name: opts.name ?? '',
    p_expect: opts.expect ?? null,
    p_round: match.round ?? null,
    p_stage: match.stage ?? null,
    p_p1: ev.source === 'challonge' ? match.p1?.id ?? null : null,
    p_p2: ev.source === 'challonge' ? match.p2?.id ?? null : null,
  });
  if (error) throw new HttpError(500, error.message);
  return data as HoldResult;
}

/** A friendly reason for a refused grab. */
export function heldMessage(r: HoldResult) {
  if (r.reason === 'done') return 'This match has already been scored';
  if (r.reason === 'changed') return `This match changed: ${r.holder_name ? `${r.holder_name} has it now` : 'nobody has it now'}. Check and try again.`;
  return `${r.holder_name || 'Another ref'} ${r.assigned ? 'is assigned to' : 'already has'} this match`;
}

const NOTE = 'Clash Ref · ref ';

/** Same reading of a match row as the database function. */
export function parseHold(row: { status: string | null; ref_id: string | null; notes: string | null; updated_at: string; ref_name?: string | null }): Hold | null {
  const status = row.status ?? 'pending';
  if (status === 'logged' || status === 'submitted') return null;
  const notes = row.notes ?? '';
  const noteKey = notes.startsWith(NOTE) ? notes.slice(NOTE.length).split(' · ')[0] : null;
  const fromNote = { name: notes.split(' · ')[2] ?? '', assigned: notes.endsWith(' · assigned') };
  if (row.ref_id) {
    const key = `p:${row.ref_id}`;
    return noteKey === key
      ? { holder: key, ...fromNote, status, since: row.updated_at }
      : { holder: key, name: row.ref_name ?? 'A ref', assigned: status === 'grabbed', status, since: row.updated_at };
  }
  if (noteKey?.startsWith('t:') && (status === 'grabbed' || status === 'in_progress'))
    return { holder: noteKey, ...fromNote, status, since: row.updated_at };
  return null;
}

/** Who has each match on this board, keyed by bracket match id. */
export async function holdsFor(ev: EventData): Promise<Record<string, Hold>> {
  const db = adminClient();
  const cols = 'challonge_match_id, bracket_match_id, status, ref_id, notes, updated_at, ref:players!matches_ref_id_fkey(display_name)';
  let rows: Record<string, unknown>[] = [];
  if (ev.source === 'engine') {
    const ids = ev.matches.map((m) => m.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await db.from('matches').select(cols).in('bracket_match_id', ids.slice(i, i + 200)).in('status', ['grabbed', 'in_progress', 'pending']);
      rows.push(...(data ?? []));
    }
  } else {
    const t = await tournamentFor(ev);
    if (!t) return {};
    const { data } = await db.from('matches').select(cols).eq('tournament_id', t).not('challonge_match_id', 'is', null).in('status', ['grabbed', 'in_progress', 'pending']);
    rows = data ?? [];
  }
  const out: Record<string, Hold> = {};
  for (const r of rows as { challonge_match_id: string | null; bracket_match_id: string | null; status: string; ref_id: string | null; notes: string | null; updated_at: string; ref: { display_name: string } | null }[]) {
    const h = parseHold({ ...r, ref_name: r.ref?.display_name });
    const id = ev.source === 'engine' ? r.bracket_match_id : r.challonge_match_id;
    if (h && id) out[id] = h;
  }
  return out;
}
