import { requireApprover } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { HELD_NOTE } from '@/lib/stats';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Results held for an organiser (status 'logged', which CSP stats ignore). */
export async function GET() {
  try {
    await requireApprover();
    const { data, error } = await adminClient()
      .from('matches')
      .select('id, played_at, score1, score2, sets_won1, sets_won2, notes, tournaments(name), match_players(player_id, total_points, winner, players!match_players_player_id_fkey(display_name))')
      .eq('status', 'logged')
      .ilike('notes', `${HELD_NOTE}%`)
      .order('played_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    type MP = { player_id: string; total_points: number; winner: boolean; players: { display_name: string } | null };
    return Response.json({
      results: (data ?? []).map((m) => {
        const mps = (m.match_players ?? []) as unknown as MP[];
        return {
          id: m.id,
          playedAt: m.played_at,
          event: (m.tournaments as unknown as { name: string } | null)?.name ?? null,
          reason: String(m.notes ?? '').slice(HELD_NOTE.length + 3).replace(/ · was:\w+$/, '') || null,
          players: mps.map((p) => ({ name: p.players?.display_name ?? '?', points: p.total_points, winner: p.winner })),
        };
      }),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
