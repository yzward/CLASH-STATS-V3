import { decide } from '@/lib/approve';
import { requireApprover } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Accept or decline one held result. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireApprover();
    const { action } = (await req.json()) as { action?: string };
    if (action !== 'accept' && action !== 'decline') throw new HttpError(400, 'action must be accept or decline');
    return Response.json(await decide([(await ctx.params).id], action, me.name));
  } catch (e) {
    return errorResponse(e);
  }
}
