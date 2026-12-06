import { requireRef } from '@/lib/auth';
import { heldMessage, hold, holderKey } from '@/lib/holds';
import { HttpError, errorResponse } from '@/lib/http';
import { claim, findMatch, release, reopen } from '@/lib/providers';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ id: string; mid: string }> }) {
  try {
    const ref = await requireRef();
    const { id, mid } = await ctx.params;
    const body = (await req.json()) as { action: string; expect?: string | null };
    // Always act on fresh state so two devices can't trample each other.
    const { ev, match } = await findMatch(id, decodeURIComponent(mid));
    const me = holderKey(ref);
    // An organiser can take over or free a match someone else has, but only the hold they were shown.
    const expect = ref.perms.approve && typeof body.expect === 'string' ? body.expect : null;

    if (body.action === 'claim') {
      if (match.state !== 'open' || !match.p1 || !match.p2) throw new HttpError(409, 'Match is not ready to play');
      const h = await hold('grab', ev, match, me, { name: ref.name, expect });
      if (!h.ok && h.reason !== 'no_event') throw new HttpError(409, heldMessage(h));
      try {
        // no_event = no CSP tournament for this bracket yet: fall back to Challonge's underway flag alone.
        await claim(ev, match, h.ok);
      } catch (e) {
        if (h.ok) await hold('release', ev, match, me).catch(() => {});
        throw e;
      }
      return Response.json({ ok: true, hold: h.ok ? h : null });
    }
    if (body.action === 'release') {
      const h = await hold('release', ev, match, me, { expect });
      if (!h.ok && h.reason === 'held') throw new HttpError(409, heldMessage(h));
      // Still held (an assigned ref backing out keeps the assignment) → leave Challonge's flag alone too.
      if (!h.ok || !h.holder) await release(ev, match);
      return Response.json({ ok: true, hold: h.ok ? h : null });
    }
    if (body.action === 'reopen') {
      await reopen(ev, match);
      return Response.json({ ok: true });
    }
    throw new HttpError(400, 'Unknown action');
  } catch (e) {
    return errorResponse(e);
  }
}
