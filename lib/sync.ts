import 'server-only';
import { proposeWithAi } from './ai';
import { norm, exactPlayer, rosterFor } from './stats';
import type { EventData } from './types';

export interface LocalSummary {
  localId: string;
  label: string;
  p1Name: string;
  p2Name: string;
  startedAt: string;
  finishedAt: string | null;
  winner: 1 | 2;
  csv: string;
}

export interface ProposalItem {
  localId: string;
  eventMatchId: string | null;
  swap: boolean;
  p1PlayerId: string | null;
  p2PlayerId: string | null;
  confidence: 'exact' | 'high' | 'medium' | 'low';
  reason: string;
  warning: string | null;
}

export async function propose(ev: EventData | null, local: LocalSummary[]) {
  const roster = await rosterFor(ev);
  const candidates = (ev?.matches ?? []).filter((m) => m.p1 && m.p2);
  const used = new Set<string>();
  const items = new Map<string, ProposalItem>();

  // 1. Exact pass: same two names (either order) on exactly one bracket match.
  for (const l of local) {
    const a = norm(l.p1Name);
    const b = norm(l.p2Name);
    const hits = candidates.filter((m) => {
      const x = norm(m.p1!.name);
      const y = norm(m.p2!.name);
      return (x === a && y === b) || (x === b && y === a);
    });
    if (ev && hits.length !== 1) continue;
    const m = hits[0] ?? null;
    if (m) used.add(m.id);
    const swap = m ? norm(m.p1!.name) !== a : false;
    const s1 = m ? (swap ? m.p2! : m.p1!) : null;
    const s2 = m ? (swap ? m.p1! : m.p2!) : null;
    const p1 = s1?.playerId ?? exactPlayer(s1?.name ?? l.p1Name, roster);
    const p2 = s2?.playerId ?? exactPlayer(s2?.name ?? l.p2Name, roster);
    items.set(l.localId, {
      localId: l.localId, eventMatchId: m?.id ?? null, swap, p1PlayerId: p1, p2PlayerId: p2,
      confidence: 'exact', reason: m ? 'Names match exactly' : 'No bracket; names matched to players', warning: null,
    });
  }

  // 2. AI pass for anything left: fuzzy names, nicknames, timing.
  const pending = local.filter((l) => {
    const it = items.get(l.localId);
    return !it || !it.p1PlayerId || !it.p2PlayerId;
  });
  let aiUsed = false;
  if (pending.length) {
    const unresolved = new Set<string>();
    for (const l of pending) {
      const it = items.get(l.localId);
      if (!it?.p1PlayerId) unresolved.add(l.p1Name);
      if (!it?.p2PlayerId) unresolved.add(l.p2Name);
    }
    const free = candidates.filter((m) => !used.has(m.id));
    for (const m of free) {
      if (!m.p1!.playerId && !exactPlayer(m.p1!.name, roster)) unresolved.add(m.p1!.name);
      if (!m.p2!.playerId && !exactPlayer(m.p2!.name, roster)) unresolved.add(m.p2!.name);
    }
    const ai = await proposeWithAi({
      local: pending,
      eventMatches: free.map((m) => ({
        id: m.id, stage: m.stage, p1: m.p1!.name, p2: m.p2!.name, state: m.state, scores: m.scores,
        completedAt: m.completedAt, startedAt: m.startedAt,
      })),
      roster: roster.map((r) => ({ id: r.id, aliases: r.aliases })),
      unresolvedNames: [...unresolved],
    }).catch((e) => {
      console.error('AI sync failed', e);
      return null;
    });
    if (ai) {
      aiUsed = true;
      const ids = new Set(roster.map((r) => r.id));
      const nameToPlayer = new Map(
        ai.players.filter((p) => p.playerId && ids.has(p.playerId)).map((p) => [p.name, p.playerId!]),
      );
      const lookup = (name: string, known?: string | null) => known ?? exactPlayer(name, roster) ?? nameToPlayer.get(name) ?? null;
      for (const l of pending) {
        const g = ai.matches.find((x) => x.localId === l.localId);
        const prev = items.get(l.localId);
        const m = g?.eventMatchId ? free.find((x) => x.id === g.eventMatchId && !used.has(x.id)) : undefined;
        if (m) used.add(m.id);
        const swap = m ? Boolean(g?.swap) : false;
        const s1 = m ? (swap ? m.p2! : m.p1!) : null;
        const s2 = m ? (swap ? m.p1! : m.p2!) : null;
        items.set(l.localId, {
          localId: l.localId,
          eventMatchId: m?.id ?? prev?.eventMatchId ?? null,
          swap: m ? swap : prev?.swap ?? false,
          p1PlayerId: prev?.p1PlayerId ?? lookup(s1?.name ?? l.p1Name, s1?.playerId) ?? lookup(l.p1Name),
          p2PlayerId: prev?.p2PlayerId ?? lookup(s2?.name ?? l.p2Name, s2?.playerId) ?? lookup(l.p2Name),
          confidence: g?.confidence ?? 'low',
          reason: g?.reason ?? 'No suggestion',
          warning: null,
        });
      }
    }
  }

  // 3. Warnings: bracket already has a different result.
  for (const l of local) {
    const it = items.get(l.localId) ?? {
      localId: l.localId, eventMatchId: null, swap: false, p1PlayerId: exactPlayer(l.p1Name, roster),
      p2PlayerId: exactPlayer(l.p2Name, roster), confidence: 'low' as const, reason: 'No match found', warning: null,
    };
    const m = candidates.find((x) => x.id === it.eventMatchId);
    if (m?.state === 'complete' && m.winnerSide) {
      const localWinnerOnBracket = it.swap ? (l.winner === 1 ? 2 : 1) : l.winner;
      if (localWinnerOnBracket !== m.winnerSide) it.warning = `Bracket already shows the other player winning (${m.scores})`;
    }
    items.set(l.localId, it);
  }

  return {
    items: local.map((l) => items.get(l.localId)!),
    eventMatches: candidates.map((m) => ({ id: m.id, label: `${m.identifier || m.stage}: ${m.p1!.name} vs ${m.p2!.name}`, state: m.state })),
    roster: roster.map((r) => ({ id: r.id, name: r.name })).sort((a, b) => a.name.localeCompare(b.name)),
    aiUsed,
  };
}
