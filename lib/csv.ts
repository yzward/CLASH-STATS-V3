import { SHORT, tally, withSets, type PointType } from './scoring';
import type { LocalMatch } from './store';

const TYPES: PointType[] = ['Xtreme', 'Over', 'Burst', 'Spin', 'Penalty', 'Warning'];

function cell(v: unknown) {
  const s = v == null ? '' : String(v);
  // Quote, and neutralise spreadsheet formulas in typed names.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
const rows = (r: unknown[][]) => r.map((x) => x.map(cell).join(',')).join('\n') + '\n';

export function matchesCsv(list: LocalMatch[]) {
  const head = [
    'match', 'mode', 'event', 'bracket_match', 'label', 'ref', 'player1', 'player2', 'winner', 'score',
    'sets1', 'sets2', 'first_to', 'sets_to_win',
    ...TYPES.map((t) => `p1_${SHORT[t]}`), ...TYPES.map((t) => `p2_${SHORT[t]}`),
    'started_at', 'finished_at', 'result_sent', 'stats_saved',
  ];
  return rows([
    head,
    ...list.map((m) => {
      const t = tally(m.events, m.rules);
      const last = t.setScores[t.setScores.length - 1] ?? [t.s1, t.s2];
      return [
        m.localId, m.mode, m.eventName ?? m.eventKey ?? '', m.matchId ?? '', m.label, m.refName, m.p1Name, m.p2Name,
        t.winner ? (t.winner === 1 ? m.p1Name : m.p2Name) : '',
        m.rules.setsToWin === 1 ? `${last[0]}-${last[1]}` : `${t.sets1}-${t.sets2}`,
        t.sets1, t.sets2, m.rules.pointCap, m.rules.setsToWin,
        ...TYPES.map((x) => t.finishes[1][x]), ...TYPES.map((x) => t.finishes[2][x]),
        m.startedAt, m.finishedAt ?? '', m.pushed ? 'yes' : 'no', m.statsSaved ? 'yes' : 'no',
      ];
    }),
  ]);
}

export function finishesCsv(list: LocalMatch[]) {
  return rows([
    ['match', 'set', 'time', 'player', 'player_name', 'finish', 'points_to', 'reason'],
    ...list.flatMap((m) =>
      withSets(m.events, m.rules).map((e) => [
        m.localId, e.set, new Date(e.at).toISOString(), e.player, e.player === 1 ? m.p1Name : m.p2Name, SHORT[e.type],
        e.type === 'Penalty' ? (e.player === 1 ? m.p2Name : m.p1Name) : e.type === 'Warning' ? '' : e.player === 1 ? m.p1Name : m.p2Name,
        e.reason ?? '',
      ]),
    ),
  ]);
}

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
