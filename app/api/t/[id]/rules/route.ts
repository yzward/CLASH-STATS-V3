import { requireApprover } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { parseRules } from '@/lib/parse';
import { getEvent } from '@/lib/providers';
import { tournamentFor } from '@/lib/stats';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Organisers set the event's match rules (point cap, sets to win). Every ref's device then uses them. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireApprover();
    const rules = parseRules(await req.json());
    if (![3, 4, 5, 7].includes(rules.pointCap) || ![1, 2].includes(rules.setsToWin)) throw new HttpError(400, 'Pick first to 3, 4, 5 or 7, and 1 set or best of 3');
    const ev = await getEvent((await ctx.params).id);
    if (ev.source === 'engine' && ev.rules.pointCap) throw new HttpError(409, 'This bracket\'s rules are set in the Clash Engine');
    const t = await tournamentFor(ev);
    if (!t) throw new HttpError(409, 'This bracket isn\'t linked to a CSP tournament, so its rules can\'t be saved');
    const { error } = await adminClient().from('tournaments').update({ point_cap: rules.pointCap, sets_to_win: rules.setsToWin }).eq('id', t);
    if (error) throw new HttpError(500, /column/.test(error.message) ? 'Event rules aren\'t set up in the database yet' : error.message);
    return Response.json({ ok: true, rules });
  } catch (e) {
    return errorResponse(e);
  }
}
