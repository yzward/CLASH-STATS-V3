import {
  ChallongeError, getEvent, markUnderway, parseTournamentId, reopenMatch, reportMatch, unmarkUnderway,
} from '@/lib/challonge';
import { pinOk } from '@/lib/pin';
import type { ReportAction } from '@/lib/types';

export const dynamic = 'force-dynamic';

const CSV = /^\d{1,2}-\d{1,2}(,\d{1,2}-\d{1,2}){0,6}$/;

export async function POST(req: Request, ctx: { params: Promise<{ id: string; mid: string }> }) {
  if (!pinOk(req)) return Response.json({ error: 'Wrong or missing event PIN' }, { status: 401 });
  try {
    const { id: rawId, mid: rawMid } = await ctx.params;
    const id = parseTournamentId(rawId);
    const mid = Number(rawMid);
    if (!Number.isInteger(mid)) throw new ChallongeError(400, 'Bad match id');
    const body = (await req.json()) as ReportAction;

    // Always act on fresh state so two devices can't trample each other.
    const ev = await getEvent(id);
    const match = ev.matches.find((m) => m.id === mid);
    if (!match) throw new ChallongeError(404, 'Match not found');

    switch (body.action) {
      case 'claim':
        if (match.state !== 'open') throw new ChallongeError(409, 'Match is not ready to play');
        if (match.underway) throw new ChallongeError(409, 'Another ref already has this match');
        await markUnderway(id, mid);
        break;
      case 'release':
        if (match.underway) await unmarkUnderway(id, mid);
        break;
      case 'reopen':
        if (match.state !== 'complete') throw new ChallongeError(409, 'Match is not complete');
        await reopenMatch(id, mid);
        break;
      case 'report': {
        if (match.state !== 'open') throw new ChallongeError(409, 'Match already reported or not ready');
        if (!CSV.test(body.csv)) throw new ChallongeError(400, 'Bad score format');
        const winner = body.winner === 1 ? match.p1 : body.winner === 2 ? match.p2 : null;
        if (!winner) throw new ChallongeError(400, 'Bad winner');
        await reportMatch(id, mid, body.csv, winner.id);
        break;
      }
      default:
        throw new ChallongeError(400, 'Unknown action');
    }
    return Response.json({ ok: true });
  } catch (e) {
    const status = e instanceof ChallongeError ? e.status : 500;
    return Response.json({ error: (e as Error).message }, { status });
  }
}
