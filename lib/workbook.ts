import { SHORT, tally, withSets, type PointType } from './scoring';
import type { LocalMatch } from './store';
import { xlsx, type Cell } from './xlsx';

const FIN = ['EXT', 'OVR', 'BUR', 'SPN', 'WRN', 'PEN'] as const;
type Fin = (typeof FIN)[number];
const PTS: Record<Fin, number> = { EXT: 3, OVR: 2, BUR: 2, SPN: 1, WRN: 0, PEN: 1 };

/** One match, in a shape both the device log and CSP rows can fill. */
export interface WbMatch {
  playedAt: string;
  event: string;
  label: string;
  ref: string;
  p1: string;
  p2: string;
  score1: number | string;
  score2: number | string;
  winner: string;
  status: string;
  /** Points as scored when a finish went past the cap (e.g. "6-4"); the scores above are capped. */
  trueScore?: string;
  /** The ref's note, if any. */
  notes?: string;
  /** Finish log; for PEN/WRN, `player` is who committed it. */
  points: { at: string; set: number; player: 1 | 2; finish: Fin }[];
}

const count = (m: WbMatch, p: 1 | 2, f: Fin) => m.points.filter((x) => x.player === p && x.finish === f).length;
const time = (s: string) => (s ? new Date(s).toLocaleString('en-NZ') : '');

/** Same four tabs as the original Clash Stats V3 "Export to Sheet". */
export function workbook(list: WbMatch[]) {
  const results: Cell[][] = [
    ['Date', 'Event', 'Round', 'Player 1', 'Score 1', ...FIN.map((f) => `P1 ${f}`), 'Player 2', 'Score 2', ...FIN.map((f) => `P2 ${f}`), 'Winner', 'True score', 'Referee', 'Status', 'Notes'],
    ...list.map((m) => [
      time(m.playedAt), m.event, m.label, m.p1, m.score1, ...FIN.map((f) => count(m, 1, f)),
      m.p2, m.score2, ...FIN.map((f) => count(m, 2, f)), m.winner, m.trueScore ?? '', m.ref, m.status, m.notes ?? '',
    ]),
  ];

  const players = new Map<string, { w: number; l: number } & Record<Fin, number>>();
  const row = (n: string) => players.get(n) ?? players.set(n, { w: 0, l: 0, EXT: 0, OVR: 0, BUR: 0, SPN: 0, WRN: 0, PEN: 0 }).get(n)!;
  for (const m of list) {
    for (const p of [1, 2] as const) {
      const r = row(p === 1 ? m.p1 : m.p2);
      if (m.winner) (m.winner === (p === 1 ? m.p1 : m.p2) ? r.w++ : r.l++);
      for (const f of FIN) r[f] += count(m, p, f);
    }
  }
  const standings: Cell[][] = [
    ['Blader', 'Win/Loss', 'Wins', 'Losses', 'EXT (3)', 'OVR (2)', 'BUR (2)', 'SPN (1)', 'WRN', 'PEN'],
    ...[...players].sort((a, b) => b[1].w - a[1].w || a[1].l - b[1].l || a[0].localeCompare(b[0]))
      .map(([n, r]) => [n, `${r.w}W - ${r.l}L`, r.w, r.l, r.EXT, r.OVR, r.BUR, r.SPN, r.WRN, r.PEN]),
  ];

  const all = list.flatMap((m) => m.points);
  const totals: Cell[][] = [
    ['Stat', 'Total'],
    ...FIN.map((f) => [`${f}${PTS[f] ? ` (${PTS[f]} pt${PTS[f] > 1 ? 's' : ''})` : ''}`, all.filter((x) => x.finish === f).length]),
    ['Matches played', list.length],
  ];

  const raw: Cell[][] = [
    ['Time', 'Event', 'Round', 'Player 1', 'Player 2', 'Set', 'By', 'Finish', 'Points to', 'Referee'],
    ...list.flatMap((m) => m.points.map((x) => {
      const by = x.player === 1 ? m.p1 : m.p2;
      const other = x.player === 1 ? m.p2 : m.p1;
      return [time(x.at), m.event, m.label, m.p1, m.p2, x.set, by, x.finish, x.finish === 'WRN' ? '' : x.finish === 'PEN' ? other : by, m.ref];
    })),
  ];

  return xlsx([
    { name: 'Match Results', rows: results },
    { name: 'Player Standings', rows: standings },
    { name: 'Event Totals', rows: totals },
    { name: 'Raw Point Logs', rows: raw },
  ]);
}

export function fromDevice(m: LocalMatch): WbMatch {
  const t = tally(m.events, m.rules);
  const last = t.setScores[t.setScores.length - 1] ?? [t.s1, t.s2];
  const single = m.rules.setsToWin === 1;
  const cap = (n: number) => Math.min(n, m.rules.pointCap);
  const over = t.setScores.some(([a, b]) => a > m.rules.pointCap || b > m.rules.pointCap);
  return {
    playedAt: m.startedAt, event: m.eventName ?? m.eventKey ?? 'Offline', label: m.label, ref: m.refName,
    p1: m.p1Name, p2: m.p2Name,
    score1: single ? cap(last[0]) : t.sets1, score2: single ? cap(last[1]) : t.sets2,
    trueScore: over ? t.setScores.map(([a, b]) => `${a}-${b}`).join(', ') : undefined,
    winner: t.winner ? (t.winner === 1 ? m.p1Name : m.p2Name) : '',
    notes: m.refNote?.trim() || undefined,
    status: !m.finishedAt ? 'In progress' : m.statsSaved ? (m.note ?? 'Synced') : m.pushed ? 'Result sent' : 'Not synced',
    points: withSets(m.events, m.rules).map((e) => ({ at: new Date(e.at).toISOString(), set: e.set, player: e.player, finish: SHORT[e.type as PointType] as Fin })),
  };
}

export function saveFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

