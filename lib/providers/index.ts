import 'server-only';
import { HttpError } from '../http';
import type { EventData, EventMatch, ReportInput } from '../types';
import { challonge, getChallongeEvent, parseChallongeId } from './challonge';
import { getEngineEvent, parseEngineId, reportEngine } from './engine';
import { cached, forget } from './retry';

/** "e:<uuid>" or a bracket.clash.co.nz link → engine; anything else → Challonge. */
export function parseKey(input: string): { source: 'challonge' | 'engine'; id: string } {
  const s = decodeURIComponent(input).trim();
  if (s.startsWith('e:') || s.includes('bracket.clash.co.nz')) return { source: 'engine', id: parseEngineId(s) };
  return { source: 'challonge', id: parseChallongeId(s) };
}

export function getEvent(key: string): Promise<EventData> {
  const k = parseKey(key);
  return k.source === 'engine' ? getEngineEvent(k.id) : getChallongeEvent(k.id);
}

const cacheKey = (key: string) => { const k = parseKey(key); return `${k.source}:${k.id}`; };
/** For board polling only. Writes always read fresh. */
export const getEventCached = (key: string) => cached(cacheKey(key), 4000, () => getEvent(key));

export async function findMatch(key: string, matchId: string): Promise<{ ev: EventData; match: EventMatch }> {
  const ev = await getEvent(key);
  const match = ev.matches.find((m) => m.id === matchId);
  if (!match) throw new HttpError(404, 'Match not found');
  return { ev, match };
}

/** Mark the match underway on Challonge. `mine` = Clash Ref already gave this ref the match, so underway is fine. */
export async function claim(ev: EventData, match: EventMatch, mine = false) {
  if (!ev.canClaim) return;
  if (match.state !== 'open') throw new HttpError(409, 'Match is not ready to play');
  if (match.underway) {
    if (mine) return;
    throw new HttpError(409, 'Another ref already has this match');
  }
  await challonge.claim(ev.sourceId, match.id);
  forget(cacheKey(ev.key));
}

export async function release(ev: EventData, match: EventMatch) {
  if (ev.canClaim && match.underway) await challonge.release(ev.sourceId, match.id);
  forget(cacheKey(ev.key));
}

export async function reopen(ev: EventData, match: EventMatch) {
  if (!ev.canReopen) throw new HttpError(400, 'Reopen this match in the Clash Engine admin');
  if (match.state !== 'complete') throw new HttpError(409, 'Match is not complete');
  await challonge.reopen(ev.sourceId, match.id);
  forget(cacheKey(ev.key));
}

const CSV = /^\d{1,2}-\d{1,2}(,\d{1,2}-\d{1,2}){0,6}$/;

/** The bracket already shows this exact winner: a retry, a double tap, or the outbox resending. */
const alreadyIn = (m: EventMatch | undefined, r: ReportInput) => m?.state === 'complete' && m.winnerSide === r.winner;

export async function report(ev: EventData, match: EventMatch, r: ReportInput, actor: string) {
  if (!CSV.test(r.csv) || (r.winner !== 1 && r.winner !== 2)) throw new HttpError(400, 'Bad result');
  if (alreadyIn(match, r)) return;
  if (match.state !== 'open' || !match.p1 || !match.p2) throw new HttpError(409, 'Match already reported or not ready');
  try {
    if (ev.source === 'engine') await reportEngine(ev.sourceId, match, r, actor);
    else await challonge.report(ev.sourceId, match.id, match, r);
  } catch (e) {
    // The write may have landed even though the reply was lost or rejected as a duplicate. Check before failing.
    const fresh = await getEvent(ev.key).catch(() => null);
    if (!alreadyIn(fresh?.matches.find((x) => x.id === match.id), r)) throw e;
  } finally {
    forget(cacheKey(ev.key));
  }
}
