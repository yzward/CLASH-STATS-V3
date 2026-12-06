import { PASS_HOURS, requireApprover } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Who an organiser can assign: accounts whose CSP role can score, plus temp/remote refs approved today. */
export async function GET() {
  try {
    await requireApprover();
    const db = adminClient();
    const since = new Date(Date.now() - PASS_HOURS * 3600_000).toISOString();
    const [roles, passes] = await Promise.all([
      db.from('user_roles').select('player_id, roles(permissions), players!user_roles_player_id_fkey(display_name, deleted_at)'),
      db.from('temp_ref_requests').select('id, name, is_remote, linked_player_id').eq('status', 'approved').gte('updated_at', since),
    ]);
    if (roles.error) throw roles.error;
    if (passes.error) throw passes.error;
    const refs = new Map<string, { holder: string; name: string; kind: 'ref' | 'remote' | 'temp' }>();
    for (const r of roles.data as unknown as { player_id: string; roles: { permissions: Record<string, boolean> } | null; players: { display_name: string; deleted_at: string | null } | null }[]) {
      if (r.roles?.permissions?.can_score_matches !== true || !r.players || r.players.deleted_at) continue;
      refs.set(`p:${r.player_id}`, { holder: `p:${r.player_id}`, name: r.players.display_name, kind: 'ref' });
    }
    for (const p of passes.data) {
      const holder = p.linked_player_id ? `p:${p.linked_player_id}` : `t:${p.id}`;
      if (!refs.has(holder)) refs.set(holder, { holder, name: p.name, kind: p.linked_player_id ? 'remote' : 'temp' });
    }
    return Response.json({ refs: [...refs.values()].sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (e) {
    return errorResponse(e);
  }
}
