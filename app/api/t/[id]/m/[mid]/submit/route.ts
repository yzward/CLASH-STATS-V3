import { refTag, requireRef } from '@/lib/auth';
import { holderKey, holdsFor } from '@/lib/holds';
import { HttpError, errorResponse } from '@/lib/http';
import { findMatch, report } from '@/lib/providers';
import { parseMatchBody } from '@/lib/parse';
import { reportFor } from '@/lib/scoring';
import { eventRules } from '@/lib/rules';
import { rulesFor, rulesSentence } from '@/lib/phase';
import { exactPlayer, rosterFor, saveStats } from '@/lib/stats';

export const dynamic = 'force-dynamic';

/** Push the result to Challonge / Clash Engine, then save stats to CSP if both players can be identified. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; mid: string }> }) {
  try {
    const ref = await requireRef();
    const { id, mid } = await ctx.params;
    const body = await req.json();
    const { events, rules: deviceRules, startedAt, hold: signOffHold } = parseMatchBody(body);
    const so = (body?.signOff ?? {}) as { p1?: unknown; p2?: unknown };
    const bothAccepted = so.p1 === true && so.p2 === true;
    // Online is real time: stats save straight away, unless the players disputed it or the device wants organiser sign-off.
    const { ev, match } = await findMatch(id, decodeURIComponent(mid));
    // The event's rules win over whatever the device sent, so a ref can't score to a different cap.
    const settings = await eventRules(ev);
    const { signOff } = settings;
    const rules = rulesFor({ rules: settings.rules, rulesFrom: settings.from, stageRules: settings.stageRules }, match);
    // Who accepts the result is the organiser's call too: hold it when the event says so,
    // whatever the device was set to.
    const hold = signOffHold ?? (signOff === 'admin' ? 'organiser sign-off' : signOff === 'players' && !bothAccepted ? 'players didn\'t sign off' : undefined);
    const r = reportFor(events, rules); // the server works the score out itself from the point log
    if (!r) {
      const changed = rules.pointCap !== deviceRules.pointCap || rules.setsToWin !== deviceRules.setsToWin;
      throw new HttpError(changed ? 409 : 400, changed
        ? `This match is now ${rulesSentence(rules)}. Your scorer has switched over: keep scoring to that.`
        : 'Match is not finished');
    }
    // Someone else has this match (grabbed or assigned): don't let a second device report over them. Organisers can.
    if (!ref.perms.approve) {
      const h = (await holdsFor(ev).catch(() => ({} as Awaited<ReturnType<typeof holdsFor>>)))[match.id];
      if (h && h.holder !== holderKey(ref) && match.state === 'open')
        throw new HttpError(409, `${h.name || 'Another ref'} has this match. Ask them or an organiser to release it.`);
    }

    await report(ev, match, r, refTag(ref));

    let stats: { status: string; matchId?: string; reason?: string };
    try {
      let p1 = match.p1?.playerId ?? null;
      let p2 = match.p2?.playerId ?? null;
      if (!p1 || !p2) {
        const roster = await rosterFor(ev);
        p1 ??= exactPlayer(match.p1!.name, roster);
        p2 ??= exactPlayer(match.p2!.name, roster);
      }
      if (p1 && p2) {
        stats = await saveStats({
          ev, match, p1PlayerId: p1, p2PlayerId: p2, refPlayerId: ref.playerId, rules, events,
          playedAt: startedAt ?? new Date().toISOString(), reportedToSource: true, hold,
        });
      } else {
        stats = { status: 'needs_sync', reason: `Couldn't match ${!p1 ? match.p1!.name : match.p2!.name} to a CSP player` };
      }
    } catch (e) {
      stats = { status: 'needs_sync', reason: (e as Error).message };
    }
    return Response.json({ ok: true, csv: r.csv, stats });
  } catch (e) {
    return errorResponse(e);
  }
}
