import { requireApprover } from '@/lib/auth';
import { hold, holderKey } from '@/lib/holds';
import { HttpError, errorResponse } from '@/lib/http';
import { getEvent } from '@/lib/providers';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const KEY = /^[pt]:[0-9a-f-]{36}$/;

type Item = { matchId: string; holder: string | null; name?: string; expect: string };

/**
 * Assign (or unassign) refs to matches. Organisers only. Each item says who the organiser saw on the match
 * (`expect`, '' = nobody): if that changed in the meantime, the item is refused so nobody is moved by accident.
 * One request for the lot ("confirm all"), with a result per match.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireApprover();
    const { items } = (await req.json()) as { items: Item[] };
    if (!Array.isArray(items) || !items.length || items.length > 64) throw new HttpError(400, 'Nothing to assign');
    for (const i of items) {
      if (typeof i?.matchId !== 'string' || typeof i.expect !== 'string') throw new HttpError(400, 'Bad assignment');
      if (i.holder !== null && !KEY.test(String(i.holder))) throw new HttpError(400, 'Bad ref');
      if (i.expect && !KEY.test(i.expect)) throw new HttpError(400, 'Bad assignment');
    }
    const ev = await getEvent((await ctx.params).id);
    const results = [];
    const notify: { player_id: string; type: string; message: string; link: string }[] = [];
    for (const i of items) {
      const match = ev.matches.find((m) => m.id === i.matchId);
      if (!match) { results.push({ matchId: i.matchId, ok: false, error: 'Match not found' }); continue; }
      if (match.state === 'complete') { results.push({ matchId: i.matchId, ok: false, error: 'Already played' }); continue; }
      try {
        const name = String(i.name ?? '').slice(0, 60);
        const r = await hold('assign', ev, match, holderKey(me), { holder: i.holder, name, expect: i.expect });
        if (!r.ok && r.reason === 'no_event') throw new HttpError(409, 'This bracket isn\'t linked to a CSP tournament yet');
        results.push({ matchId: i.matchId, ok: r.ok, reason: r.reason, holder: r.holder ?? null, holder_name: r.holder_name ?? null });
        if (r.ok && i.holder?.startsWith('p:') && i.holder !== i.expect) {
          // Same notification CSP V2 sends when ops assign a ref.
          notify.push({ player_id: i.holder.slice(2), type: 'ref_assigned', message: `You have been assigned a match in ${ev.name}!`, link: '/referee' });
        }
      } catch (e) {
        results.push({ matchId: i.matchId, ok: false, error: e instanceof HttpError ? e.message : 'Couldn\'t assign' });
      }
    }
    if (notify.length) await adminClient().from('notifications').insert(notify).then(() => {}, () => {});
    return Response.json({ results });
  } catch (e) {
    return errorResponse(e);
  }
}
