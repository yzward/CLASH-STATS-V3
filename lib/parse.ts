import { HttpError } from './http';
import { POINTS, type MatchRules, type PointType, type ScoreEvent } from './scoring';

const TYPES = Object.keys(POINTS) as PointType[];

export function parseRules(v: unknown): MatchRules {
  const r = (v ?? {}) as Record<string, unknown>;
  const pointCap = Number(r.pointCap);
  const setsToWin = Number(r.setsToWin);
  if (!Number.isInteger(pointCap) || pointCap < 1 || pointCap > 20) throw new HttpError(400, 'Bad point cap');
  if (!Number.isInteger(setsToWin) || setsToWin < 1 || setsToWin > 4) throw new HttpError(400, 'Bad sets to win');
  return { pointCap, setsToWin };
}

export function parseEvents(v: unknown): ScoreEvent[] {
  if (!Array.isArray(v) || v.length > 200) throw new HttpError(400, 'Bad point log');
  return v.map((e) => {
    const x = e as Record<string, unknown>;
    if ((x.player !== 1 && x.player !== 2) || !TYPES.includes(x.type as PointType)) throw new HttpError(400, 'Bad point');
    const reason = typeof x.reason === 'string' && x.reason.trim() ? x.reason.trim().slice(0, 40) : undefined;
    return { player: x.player, type: x.type as PointType, at: Number(x.at) || Date.now(), ...(reason && { reason }) };
  });
}

export function parseMatchBody(body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>;
  return {
    events: parseEvents(b.events),
    rules: parseRules(b.rules),
    startedAt: typeof b.startedAt === 'string' ? b.startedAt : null,
  };
}
