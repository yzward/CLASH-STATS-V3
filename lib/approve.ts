import 'server-only';
import { HttpError } from './http';
import { HELD_NOTE } from './stats';
import { adminClient } from './supabase/server';

const isHeld = (m: { status: string | null; notes: string | null }) => m.status === 'logged' && String(m.notes ?? '').startsWith(HELD_NOTE);

/** The flag shown to the approver, from a held match's notes. */
export const heldFlag = (notes: string | null) =>
  String(notes ?? '').slice(HELD_NOTE.length).replace(/ · was:\w+$/, '').replace(/^ · /, '') || null;

/**
 * Accept: matches become 'submitted' and every player involved has their stats refreshed once.
 * Decline: finish events go; a row Clash Ref created is deleted, a CSP row goes back to its old status.
 */
export async function decide(ids: string[], action: 'accept' | 'decline', by: string) {
  if (!ids.length || ids.length > 500) throw new HttpError(400, 'Pick between 1 and 500 results');
  const db = adminClient();
  const { data: rows, error } = await db.from('matches').select('id, status, notes').in('id', ids);
  if (error) throw error;
  const held = (rows ?? []).filter(isHeld);
  if (!held.length) throw new HttpError(404, 'None of those results are waiting for approval');
  const heldIds = held.map((m) => m.id);

  if (action === 'accept') {
    const { data: mps } = await db.from('match_players').select('player_id').in('match_id', heldIds);
    const up = await db.from('matches').update({ status: 'submitted', notes: `Clash Ref · accepted by ${by}` }).in('id', heldIds);
    if (up.error) throw up.error;
    // CSP refreshes stats on finish_events changes, not on matches, so refresh each player once here.
    for (const p of new Set((mps ?? []).map((x) => x.player_id))) await db.rpc('refresh_player_stats', { p_id: p });
  } else {
    const fe = await db.from('finish_events').delete().in('match_id', heldIds);
    if (fe.error) throw fe.error;
    for (const m of held) {
      const was = String(m.notes).match(/ · was:(\w+)$/)?.[1];
      const r = was
        ? await db.from('matches').update({ status: was, notes: `Clash Ref · declined by ${by}` }).eq('id', m.id)
        : await db.from('matches').delete().eq('id', m.id);
      if (r.error) throw r.error;
    }
  }
  return { count: heldIds.length };
}

/** Post-event: attach held results (usually an offline batch with no bracket) to a CSP tournament before approving. */
export async function link(ids: string[], tournamentId: string) {
  if (!ids.length || ids.length > 500) throw new HttpError(400, 'Pick between 1 and 500 results');
  const db = adminClient();
  const { data: t } = await db.from('tournaments').select('id').eq('id', tournamentId).is('deleted_at', null).maybeSingle();
  if (!t) throw new HttpError(404, 'Tournament not found');
  const { data: rows, error } = await db.from('matches').select('id, status, notes').in('id', ids);
  if (error) throw error;
  const heldIds = (rows ?? []).filter(isHeld).map((m) => m.id);
  if (!heldIds.length) throw new HttpError(404, 'None of those results are waiting for approval');
  const up = await db.from('matches').update({ tournament_id: tournamentId }).in('id', heldIds);
  if (up.error) throw up.error;
  return { count: heldIds.length };
}
