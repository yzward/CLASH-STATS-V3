import { requireRef } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { claim, findMatch, release, reopen } from '@/lib/providers';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ id: string; mid: string }> }) {
  try {
    await requireRef();
    const { id, mid } = await ctx.params;
    const { action } = (await req.json()) as { action: string };
    // Always act on fresh state so two devices can't trample each other.
    const { ev, match } = await findMatch(id, decodeURIComponent(mid));
    if (action === 'claim') await claim(ev, match);
    else if (action === 'release') await release(ev, match);
    else if (action === 'reopen') await reopen(ev, match);
    else throw new HttpError(400, 'Unknown action');
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
