import 'server-only';
import { HttpError } from '../http';
import type { EventData, EventMatch, ReportInput } from '../types';
import { challonge, getChallongeEvent, parseChallongeId } from './challonge';
import { getEngineEvent, parseEngineId, reportEngine } from './engine';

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

export async function findMatch(key: string, matchId: string): Promise<{ ev: EventData; match: EventMatch }> {
  const ev = await getEvent(key);
  const match = ev.matches.find((m) => m.id === matchId);
  if (!match) throw new HttpError(404, 'Match not found');
  return { ev, match };
}

export async function claim(ev: EventData, match: EventMatch) {
  if (!ev.canClaim) return;
  if (match.state !== 'open') throw new HttpError(409, 'Match is not ready to play');
  if (match.underway) throw new HttpError(409, 'Another ref already has this match');
  await challonge.claim(ev.sourceId, match.id);
}

export async function release(ev: EventData, match: EventMatch) {
  if (ev.canClaim && match.underway) await challonge.release(ev.sourceId, match.id);
}

export async function reopen(ev: EventData, match: EventMatch) {
  if (!ev.canReopen) throw new HttpError(400, 'Reopen this match in the Clash Engine admin');
  if (match.state !== 'complete') throw new HttpError(409, 'Match is not complete');
  await challonge.reopen(ev.sourceId, match.id);
}

const CSV = /^\d{1,2}-\d{1,2}(,\d{1,2}-\d{1,2}){0,6}$/;

export async function report(ev: EventData, match: EventMatch, r: ReportInput, actor: string) {
  if (match.state !== 'open' || !match.p1 || !match.p2) throw new HttpError(409, 'Match already reported or not ready');
  if (!CSV.test(r.csv) || (r.winner !== 1 && r.winner !== 2)) throw new HttpError(400, 'Bad result');
  if (ev.source === 'engine') await reportEngine(ev.sourceId, match, r, actor);
  else await challonge.report(ev.sourceId, match.id, match, r);
}
