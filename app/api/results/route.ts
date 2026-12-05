import { decide, heldFlag, link } from '@/lib/approve';
import { requireApprover } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { HELD_NOTE } from '@/lib/stats';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type MP = { player_id: string; total_points: number; sets_won: number; winner: boolean; players: { display_name: string } | null };

/** Held results grouped by event, with the finish log so the organiser can download a workbook to audit. */
export async function GET() {
  try {
    await requireApprover();
    const db = adminClient();
    const { data, error } = await db
      .from('matches')
      .select('id, played_at, score1, score2, sets_won1, sets_won2, sets_to_win, stage, challonge_round, notes, tournament_id, ref_id, tournaments(name, held_at, is_ranking_tournament), match_players(player_id, total_points, sets_won, winner, players!match_players_player_id_fkey(display_name))')
      .eq('status', 'logged')
      .ilike('notes', `${HELD_NOTE}%`)
      .order('played_at')
      .limit(1000);
    if (error) throw error;
    const rows = data ?? [];
    const ids = rows.map((m) => m.id);

    const finishes: { match_id: string; scorer_player_id: string; finish_type: string; set_number: number; created_at: string }[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data: fe } = await db.from('finish_events').select('match_id, scorer_player_id, finish_type, set_number, created_at')
        .in('match_id', ids.slice(i, i + 200)).order('created_at');
      finishes.push(...(fe ?? []));
    }
    const refIds = [...new Set(rows.map((m) => m.ref_id).filter(Boolean))] as string[];
    const { data: refs } = refIds.length ? await db.from('players').select('id, display_name').in('id', refIds) : { data: [] };
    const refName = new Map((refs ?? []).map((r) => [r.id, r.display_name]));

    const groups = new Map<string, { key: string; event: string; date: string; linked: boolean; ranked: boolean; results: unknown[] }>();
    for (const m of rows) {
      const t = m.tournaments as unknown as { name: string; held_at: string; is_ranking_tournament: boolean } | null;
      const day = String(m.played_at ?? '').slice(0, 10);
      const key = m.tournament_id ?? `day:${day}`;
      const g = groups.get(key) ?? groups.set(key, { key, event: t?.name ?? 'No linked event', date: String(t?.held_at ?? day).slice(0, 10), linked: !!t, ranked: !!t?.is_ranking_tournament, results: [] }).get(key)!;
      const mps = ((m.match_players ?? []) as unknown as MP[]);
      // match_players has no slot column: keep the order the winner/score columns imply.
      const p1 = mps.find((p) => p.total_points === m.score1 && p.sets_won === m.sets_won1) ?? mps[0];
      const p2 = mps.find((p) => p !== p1) ?? mps[1];
      g.results.push({
        id: m.id,
        playedAt: m.played_at,
        label: m.stage ?? (m.challonge_round ? `Round ${m.challonge_round}` : ''),
        flag: heldFlag(m.notes),
        ref: m.ref_id ? refName.get(m.ref_id) ?? '' : 'temp ref',
        bestOf: m.sets_to_win,
        p1: { id: p1?.player_id, name: p1?.players?.display_name ?? '?', score: m.sets_to_win > 1 ? m.sets_won1 : m.score1, winner: !!p1?.winner },
        p2: { id: p2?.player_id, name: p2?.players?.display_name ?? '?', score: m.sets_to_win > 1 ? m.sets_won2 : m.score2, winner: !!p2?.winner },
        points: finishes.filter((f) => f.match_id === m.id).map((f) => ({
          at: f.created_at, set: f.set_number, player: f.scorer_player_id === p1?.player_id ? 1 : 2, finish: f.finish_type,
        })),
      });
    }
    // Tournaments an unlinked batch can be attached to: anything held from a month before to a week after.
    const from = new Date(Date.now() - 30 * 864e5).toISOString(), to = new Date(Date.now() + 7 * 864e5).toISOString();
    const { data: ts } = await db.from('tournaments').select('id, name, held_at, is_ranking_tournament')
      .is('deleted_at', null).gte('held_at', from).lte('held_at', to).order('held_at', { ascending: false }).limit(100);
    return Response.json({
      groups: [...groups.values()].sort((a, b) => b.date.localeCompare(a.date)),
      tournaments: (ts ?? []).map((t) => ({ id: t.id, name: t.name, date: String(t.held_at ?? '').slice(0, 10), ranked: !!t.is_ranking_tournament })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Accept, decline, or link a batch (usually a whole event) to a tournament. */
export async function POST(req: Request) {
  try {
    const me = await requireApprover();
    const { ids, action, tournamentId } = (await req.json()) as { ids?: string[]; action?: string; tournamentId?: string };
    if (!Array.isArray(ids)) throw new HttpError(400, 'Send ids');
    if (action === 'link') {
      if (typeof tournamentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(tournamentId)) throw new HttpError(400, 'Pick a tournament');
      return Response.json(await link(ids.map(String), tournamentId));
    }
    if (action !== 'accept' && action !== 'decline') throw new HttpError(400, 'Send action: accept, decline or link');
    return Response.json(await decide(ids.map(String), action, me.name));
  } catch (e) {
    return errorResponse(e);
  }
}
