// Beyblade X scoring, ported from the CLASH-STATS-V3 ref screen.
export type PointType = 'Xtreme' | 'Over' | 'Burst' | 'Spin' | 'Penalty' | 'Warning';

export const POINTS: Record<PointType, number> = {
  Xtreme: 3,
  Over: 2,
  Burst: 2,
  Spin: 1,
  Penalty: 1, // awarded to the opponent of the player who committed it
  Warning: 0,
};

export const SHORT: Record<PointType, string> = {
  Xtreme: 'EXT',
  Over: 'OVR',
  Burst: 'BUR',
  Spin: 'SPN',
  Penalty: 'PEN',
  Warning: 'WRN',
};

/** `player` is who scored the finish, or who committed the penalty/warning. */
export interface ScoreEvent {
  player: 1 | 2;
  type: PointType;
  at: number;
}

export interface MatchRules {
  pointCap: number; // points to win a set
  setsToWin: number; // 1 = single set, 2 = best of 3
}

export interface Tally {
  s1: number;
  s2: number;
  sets1: number;
  sets2: number;
  warn1: number;
  warn2: number;
  /** Points at the end of each completed set, for reporting. */
  setScores: [number, number][];
  finished: boolean;
  winner: 1 | 2 | null;
  finishes: Record<1 | 2, Record<PointType, number>>;
}

const zero = (): Record<PointType, number> => ({
  Xtreme: 0, Over: 0, Burst: 0, Spin: 0, Penalty: 0, Warning: 0,
});

export function tally(events: ScoreEvent[], rules: MatchRules): Tally {
  const t: Tally = {
    s1: 0, s2: 0, sets1: 0, sets2: 0, warn1: 0, warn2: 0,
    setScores: [], finished: false, winner: null,
    finishes: { 1: zero(), 2: zero() },
  };
  for (const e of events) {
    if (t.finished) break;
    t.finishes[e.player][e.type]++;
    if (e.type === 'Warning') {
      if (e.player === 1) t.warn1++;
      else t.warn2++;
      continue;
    }
    const beneficiary = e.type === 'Penalty' ? (e.player === 1 ? 2 : 1) : e.player;
    if (beneficiary === 1) t.s1 += POINTS[e.type];
    else t.s2 += POINTS[e.type];

    if (t.s1 >= rules.pointCap || t.s2 >= rules.pointCap) {
      t.setScores.push([t.s1, t.s2]);
      if (t.s1 >= rules.pointCap) t.sets1++;
      else t.sets2++;
      if (t.sets1 >= rules.setsToWin || t.sets2 >= rules.setsToWin) {
        t.finished = true; // keep the final points on screen
        t.winner = t.sets1 > t.sets2 ? 1 : 2;
      } else {
        t.s1 = 0;
        t.s2 = 0;
      }
    }
  }
  return t;
}

/**
 * What goes to Challonge. Single set: points, with the winner shown at the cap
 * (same as V3). Multi-set: one "a-b" per set, which Challonge shows as sets.
 */
export function scoresCsv(t: Tally, rules: MatchRules): { score1: number; score2: number; csv: string } {
  if (rules.setsToWin === 1) {
    const [a, b] = t.setScores[0] ?? [0, 0];
    const s1 = t.winner === 1 ? rules.pointCap : a;
    const s2 = t.winner === 2 ? rules.pointCap : b;
    return { score1: s1, score2: s2, csv: `${s1}-${s2}` };
  }
  const csv = t.setScores
    .map(([a, b]) => `${Math.min(a, rules.pointCap)}-${Math.min(b, rules.pointCap)}`)
    .join(',');
  return { score1: t.sets1, score2: t.sets2, csv };
}

/** Each event with the set it happened in (events after the match ended are dropped). */
export function withSets(events: ScoreEvent[], rules: MatchRules): (ScoreEvent & { set: number })[] {
  const out: (ScoreEvent & { set: number })[] = [];
  for (let i = 0; i < events.length; i++) {
    const before = tally(events.slice(0, i), rules);
    if (before.finished) break;
    out.push({ ...events[i], set: before.setScores.length + 1 });
  }
  return out;
}

/** Total points each player earned across the match (penalties credited to the opponent). */
export function totalPoints(t: Tally): [number, number] {
  const sum = (p: 1 | 2) => {
    const o = p === 1 ? 2 : 1;
    const f = t.finishes[p];
    return f.Xtreme * 3 + f.Over * 2 + f.Burst * 2 + f.Spin + t.finishes[o].Penalty;
  };
  return [sum(1), sum(2)];
}

export function reportFor(events: ScoreEvent[], rules: MatchRules) {
  const t = tally(events, rules);
  if (!t.finished || !t.winner) return null;
  const s = scoresCsv(t, rules);
  // Points as CSP and the bracket record them: each set capped at the point cap (an Xtreme at 4 counts as 5).
  // Every finish is still logged separately, so EXT/OVR/etc. counts are unaffected.
  const points1 = t.setScores.reduce((n, [a]) => n + Math.min(a, rules.pointCap), 0);
  const points2 = t.setScores.reduce((n, [, b]) => n + Math.min(b, rules.pointCap), 0);
  return { winner: t.winner, score1: s.score1, score2: s.score2, csv: s.csv, points1, points2, setsToWin: rules.setsToWin, tally: t };
}
