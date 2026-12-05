import { requireApprover } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { HELD_NOTE } from '@/lib/stats';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Accept: the match becomes 'submitted' and both players' stats refresh.
 * Decline: its finish events are removed; a row Clash Ref created is deleted, a CSP row goes back to its old status.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireApprover();
    const { id } = await ctx.params;
    const { action } = (await req.json()) as { action?: string };
    if (action !== 'accept' && action !== 'decline') throw new HttpError(400, 'action must be accept or decline');
    const db = adminClient();
    const { data: m } = await db.from('matches').select('id, status, notes').eq('id', id).maybeSingle();
    if (!m || m.status !== 'logged' || !String(m.notes ?? '').startsWith(HELD_NOTE)) throw new HttpError(404, 'No held result with that id');

    const { data: mps } = await db.from('match_players').select('player_id').eq('match_id', id);
    if (action === 'accept') {
      const { error } = await db.from('matches').update({ status: 'submitted', notes: `Clash Ref · accepted by ${me.name}` }).eq('id', id);
      if (error) throw error;
      // Stats refresh on finish_events changes, not on matches, so refresh both players now.
      for (const p of mps ?? []) await db.rpc('refresh_player_stats', { p_id: p.player_id });
    } else {
      const fe = await db.from('finish_events').delete().eq('match_id', id);
      if (fe.error) throw fe.error;
      const was = String(m.notes).match(/ · was:(\w+)$/)?.[1];
      const { error } = was
        ? await db.from('matches').update({ status: was, notes: `Clash Ref · declined by ${me.name}` }).eq('id', id)
        : await db.from('matches').delete().eq('id', id); // created by Clash Ref: remove it (match_players cascade)
      if (error) throw error;
    }
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
