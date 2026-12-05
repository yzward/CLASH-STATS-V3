import { refTag, requireSyncer } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { holdReason, parseEvents, parseRules } from '@/lib/parse';
import { getEvent, report } from '@/lib/providers';
import { reportFor } from '@/lib/scoring';
import { saveStats } from '@/lib/stats';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

interface Item {
  localId: string;
  eventMatchId: string | null;
  swap: boolean;
  p1PlayerId: string;
  p2PlayerId: string;
  pushResult: boolean;
  events: unknown;
  rules: unknown;
  startedAt: string;
  signOff?: unknown;
}

export async function POST(req: Request) {
  try {
    const ref = await requireSyncer();
    const body = (await req.json()) as { eventKey?: string; items: Item[] };
    if (!Array.isArray(body.items) || body.items.length > 300) throw new HttpError(400, 'Bad request');
    let ev = body.eventKey ? await getEvent(body.eventKey) : null;

    const results = [];
    for (const it of body.items) {
      try {
        if (!it.p1PlayerId || !it.p2PlayerId) throw new HttpError(400, 'Pick both players');
        const rules = parseRules(it.rules);
        let events = parseEvents(it.events);
        if (it.swap) events = events.map((e) => ({ ...e, player: e.player === 1 ? 2 : 1 }) as typeof e);
        const [p1, p2] = it.swap ? [it.p2PlayerId, it.p1PlayerId] : [it.p1PlayerId, it.p2PlayerId];
        const match = it.eventMatchId ? ev?.matches.find((m) => m.id === it.eventMatchId) ?? null : null;
        if (it.eventMatchId && !match) throw new HttpError(404, 'Bracket match not found');

        let pushed = false;
        if (ev && match && it.pushResult && match.state === 'open') {
          const r = reportFor(events, rules);
          if (!r) throw new HttpError(400, 'Match is not finished');
          await report(ev, match, r, refTag(ref));
          pushed = true;
        }
        const stats = await saveStats({
          ev, match, p1PlayerId: p1, p2PlayerId: p2, refPlayerId: ref.playerId, rules, events,
          playedAt: it.startedAt, reportedToSource: pushed || match?.state === 'complete',
          // Synced results wait for an organiser unless an organiser is the one syncing.
          hold: holdReason(it.signOff) ?? (ref.perms.approve && !ref.passId ? null : `synced by ${ref.name}`),
        });
        results.push({ localId: it.localId, ok: true, pushed, ...stats });
        // Results change the bracket (next round fills in), so refresh before the next item.
        if (pushed && body.eventKey) ev = await getEvent(body.eventKey);
      } catch (e) {
        results.push({ localId: it.localId, ok: false, error: (e as Error).message });
      }
    }
    return Response.json({ results });
  } catch (e) {
    return errorResponse(e);
  }
}
