import { requireSyncer } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { getEvent } from '@/lib/providers';
import { propose, type LocalSummary } from '@/lib/sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    await requireSyncer();
    const body = (await req.json()) as { eventKey?: string; matches: LocalSummary[] };
    if (!Array.isArray(body.matches) || !body.matches.length || body.matches.length > 300) throw new HttpError(400, 'No matches to sync');
    const local = body.matches.map((m) => ({
      localId: String(m.localId), label: String(m.label ?? '').slice(0, 60),
      p1Name: String(m.p1Name).slice(0, 80), p2Name: String(m.p2Name).slice(0, 80),
      startedAt: String(m.startedAt), finishedAt: m.finishedAt ? String(m.finishedAt) : null,
      winner: m.winner === 2 ? 2 : 1, csv: String(m.csv).slice(0, 40),
    })) as LocalSummary[];
    const ev = body.eventKey ? await getEvent(body.eventKey) : null;
    return Response.json({ event: ev ? { key: ev.key, name: ev.name, source: ev.source } : null, ...(await propose(ev, local)) });
  } catch (e) {
    return errorResponse(e);
  }
}
