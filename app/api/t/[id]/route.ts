import { errorResponse } from '@/lib/http';
import { getEvent } from '@/lib/providers';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await getEvent((await ctx.params).id));
  } catch (e) {
    return errorResponse(e);
  }
}
