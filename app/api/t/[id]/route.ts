import { requireRef } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { getEvent } from '@/lib/providers';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireRef(); // online brackets are for refs, organisers and approved temp/remote refs
    return Response.json(await getEvent((await ctx.params).id));
  } catch (e) {
    return errorResponse(e);
  }
}
