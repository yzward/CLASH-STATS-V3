import { ChallongeError, getEvent, parseTournamentId } from '@/lib/challonge';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = parseTournamentId((await ctx.params).id);
    return Response.json(await getEvent(id));
  } catch (e) {
    const status = e instanceof ChallongeError ? e.status : 500;
    return Response.json({ error: (e as Error).message }, { status });
  }
}
