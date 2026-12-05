import 'server-only';
import { cookies } from 'next/headers';
import { HttpError } from './http';
import { adminClient, sessionClient } from './supabase/server';

export interface Perms {
  /** Score matches online and push results to the bracket. */
  score: boolean;
  /** Bulk-sync device scores into CSP stats. */
  sync: boolean;
  /** Download CSV exports. */
  export: boolean;
  /** Approve temp/remote refs and synced results. Their own syncs skip approval. */
  approve: boolean;
}

export interface Ref {
  userId: string;
  /** CSP player id. Null for a temp ref who isn't a CSP player. */
  playerId: string | null;
  name: string;
  /** Highest CSP role, lowercased (admin, ops, organiser, referee, player…). */
  role: string;
  perms: Perms;
  /** Set when signed in with an approved temp/remote ref pass rather than an account. */
  passId?: string;
}

const NONE: Perms = { score: false, sync: false, export: false, approve: false };
const RANK = ['admin', 'ops', 'organiser', 'referee'];
/** Old single-column roles, used only if the player has no CSP user_roles. */
const LEGACY: Record<string, Perms> = {
  admin: { score: true, sync: true, export: true, approve: true },
  ops: { score: true, sync: true, export: true, approve: true },
  organiser: { score: true, sync: true, export: true, approve: true },
  referee: { score: true, sync: true, export: true, approve: false },
};

/**
 * Permissions come from CSP's roles table (what the ops dashboard edits):
 * can_score_matches, can_submit_matches, can_manage_refs / can_complete_tournaments,
 * and can_export_scores (an extra key an admin can tick to let a non-ref export).
 */
async function permsFor(playerId: string, legacyRole: string | null) {
  const { data } = await adminClient()
    .from('user_roles')
    .select('roles(name, permissions)')
    .eq('player_id', playerId);
  const roles = (data ?? []).map((r) => (r as unknown as { roles: { name: string; permissions: Record<string, boolean> } | null }).roles).filter(Boolean) as { name: string; permissions: Record<string, boolean> }[];
  if (!roles.length) {
    const role = String(legacyRole ?? 'player').toLowerCase();
    return { role, perms: LEGACY[role] ?? NONE };
  }
  const any = (k: string) => roles.some((r) => r.permissions?.[k] === true);
  const perms: Perms = {
    score: any('can_score_matches'),
    sync: any('can_submit_matches'),
    approve: any('can_manage_refs') || any('can_complete_tournaments'),
    export: any('can_submit_matches') || any('can_export_scores'),
  };
  const names = roles.map((r) => r.name.toLowerCase());
  const role = RANK.find((r) => names.includes(r)) ?? names[0] ?? 'player';
  return { role, perms };
}

export const PASS_COOKIE = 'clash-ref-pass';
/** An approved pass lasts one event day. */
export const PASS_HOURS = 18;

/** The signed-in CSP player (or approved temp/remote ref pass), if any. */
export async function currentRef(): Promise<Ref | null> {
  const supabase = await sessionClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    const { data: p } = await adminClient()
      .from('players')
      .select('id, display_name, role, role_expires_at')
      .eq('auth_user_id', data.user.id)
      .is('deleted_at', null)
      .maybeSingle();
    if (p) {
      const expired = p.role_expires_at && new Date(p.role_expires_at) < new Date();
      const { role, perms } = await permsFor(p.id, expired ? 'player' : p.role);
      return { userId: data.user.id, playerId: p.id, name: p.display_name, role, perms };
    }
  }
  return passRef();
}

async function passRef(): Promise<Ref | null> {
  const token = (await cookies()).get(PASS_COOKIE)?.value;
  if (!token || !/^[0-9a-f-]{36}$/i.test(token)) return null;
  const { data: r } = await adminClient()
    .from('temp_ref_requests')
    .select('id, name, status, is_remote, linked_player_id, updated_at')
    .eq('session_token', token)
    .maybeSingle();
  if (!r || r.status !== 'approved') return null;
  if (Date.now() - new Date(r.updated_at).getTime() > PASS_HOURS * 3600_000) return null;
  // Remote refs are CSP players approved for the day: they keep their own role's sync/export, never approval.
  const own = r.linked_player_id ? (await permsFor(r.linked_player_id, null)).perms : NONE;
  return {
    userId: '', playerId: r.linked_player_id, name: r.name, role: r.is_remote ? 'remote_ref' : 'temp_ref', passId: r.id,
    perms: { score: true, sync: own.sync, export: true, approve: false },
  };
}

export async function requireRef(): Promise<Ref> {
  const ref = await currentRef();
  if (!ref) throw new HttpError(401, 'Sign in to ref matches');
  if (!ref.perms.score) throw new HttpError(403, `Your account (${ref.role}) can't ref matches`);
  return ref;
}

export async function requireApprover(): Promise<Ref> {
  const ref = await currentRef();
  if (!ref || ref.passId) throw new HttpError(401, 'Sign in as an organiser to approve');
  if (!ref.perms.approve) throw new HttpError(403, `Your account (${ref.role}) can't approve`);
  return ref;
}

export async function requireSyncer(): Promise<Ref> {
  const ref = await currentRef();
  if (!ref) throw new HttpError(401, 'Sign in to sync');
  if (!ref.perms.sync) throw new HttpError(403, ref.passId ? 'Temp and remote refs can\'t sync. Hand the device to an organiser, or export a CSV.' : `Your account (${ref.role}) can't sync`);
  return ref;
}

/** Tag used when reporting to Challonge / the engine. */
export const refTag = (ref: Ref) => (ref.playerId ? `ref-${ref.playerId}` : `temp-ref-${ref.passId}`);
