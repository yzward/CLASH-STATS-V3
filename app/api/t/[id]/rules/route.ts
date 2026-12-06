import { requireApprover } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { parseRules } from '@/lib/parse';
import { PHASES } from '@/lib/phase';
import { getEvent } from '@/lib/providers';
import { cleanSettings } from '@/lib/rules';
import { tournamentFor } from '@/lib/stats';
import { adminClient } from '@/lib/supabase/server';
import type { Phase } from '@/lib/types';

export const dynamic = 'force-dynamic';

const NO_COLUMN = 'Stage rules and "Result accepted by" can\'t be saved per event yet';

/**
 * Organisers set the event's match rules (optionally per stage) and who accepts results.
 * Every ref's device then follows them.
 * Body: { pointCap, setsToWin, phase? } | { phase, clear: true } | { signOff }
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireApprover();
    const body = (await req.json()) as { pointCap?: unknown; setsToWin?: unknown; signOff?: unknown; phase?: unknown; clear?: unknown };
    const ev = await getEvent((await ctx.params).id);
    const phase = body.phase == null ? null : (String(body.phase) as Phase);
    if (phase && !PHASES.some((p) => p.key === phase)) throw new HttpError(400, 'Bad stage');
    const setRules = body.pointCap !== undefined || body.setsToWin !== undefined;
    const rules = setRules ? parseRules(body) : null;
    if (rules && (![3, 4, 5, 7].includes(rules.pointCap) || ![1, 2].includes(rules.setsToWin)))
      throw new HttpError(400, 'Pick first to 3, 4, 5 or 7, and 1 set or best of 3');
    if ((rules || phase) && ev.source === 'engine' && ev.rules.pointCap) throw new HttpError(409, 'This bracket\'s rules are set in the Clash Engine');
    if (body.signOff !== undefined && !['off', 'players', 'admin'].includes(String(body.signOff))) throw new HttpError(400, 'Bad sign-off');
    if (!rules && !(phase && body.clear === true) && body.signOff === undefined) throw new HttpError(400, 'Nothing to change');

    const t = await tournamentFor(ev);
    if (!t) throw new HttpError(409, 'This bracket isn\'t linked to a CSP tournament, so its settings can\'t be saved');
    const db = adminClient();
    const update: Record<string, unknown> = {};
    if (rules && !phase) {
      update.point_cap = rules.pointCap;
      update.sets_to_win = rules.setsToWin;
    }
    if (phase || body.signOff !== undefined) {
      const cur = await db.from('tournaments').select('ref_settings').eq('id', t).maybeSingle();
      if (cur.error) throw new HttpError(409, NO_COLUMN);
      const s = cleanSettings(cur.data?.ref_settings);
      if (body.signOff !== undefined) s.signOff = body.signOff as typeof s.signOff;
      if (phase) {
        const stages = { ...s.stages };
        if (rules) stages[phase] = rules;
        else delete stages[phase];
        s.stages = Object.keys(stages).length ? stages : undefined;
      }
      update.ref_settings = s;
    }
    const { error } = await db.from('tournaments').update(update).eq('id', t);
    if (error) throw new HttpError(500, /ref_settings/.test(error.message) ? NO_COLUMN : error.message);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
