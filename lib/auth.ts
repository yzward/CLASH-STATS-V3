import 'server-only';
import { cookies } from 'next/headers';
import { HttpError } from './http';
import { adminClient, sessionClient } from './supabase/server';

export interface Ref {
  userId: string;
  /** CSP player id. Null for a temp ref who isn't a CSP player. */
  playerId: string | null;
  name: string;
  role: string;
  /** Set when signed in with an approved temp/remote ref pass rather than an account. */
  passId?: string;
}

const ALLOWED = (process.env.REF_ROLES ?? 'referee,ops,organiser,admin')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .concat(['temp_ref', 'remote_ref']);

/** Roles that can approve temp/remote refs. */
const APPROVERS = ['ops', 'organiser', 'admin'];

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
      const role = expired ? 'player' : String(p.role ?? 'player').toLowerCase();
      return { userId: data.user.id, playerId: p.id, name: p.display_name, role };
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
  return { userId: '', playerId: r.linked_player_id, name: r.name, role: r.is_remote ? 'remote_ref' : 'temp_ref', passId: r.id };
}

export async function requireRef(): Promise<Ref> {
  const ref = await currentRef();
  if (!ref) throw new HttpError(401, 'Sign in to ref matches');
  if (!ALLOWED.includes(ref.role)) throw new HttpError(403, `Your account (${ref.role}) can't ref matches`);
  return ref;
}

export async function requireApprover(): Promise<Ref> {
  const ref = await currentRef();
  if (!ref || ref.passId) throw new HttpError(401, 'Sign in as an organiser to approve refs');
  if (!APPROVERS.includes(ref.role)) throw new HttpError(403, `Your account (${ref.role}) can't approve refs`);
  return ref;
}

/** Bulk sync of device scores: full ref roles only. Day passes push results live but don't bulk-sync. */
export const canSync = (ref: Ref | null) => !!ref && !ref.passId && ALLOWED.includes(ref.role);

export async function requireSyncer(): Promise<Ref> {
  const ref = await requireRef();
  if (!canSync(ref)) throw new HttpError(403, 'Temp and remote refs can\'t sync. Hand the device to an organiser, or export a CSV.');
  return ref;
}

export const isAllowedRole = (role: string) => ALLOWED.includes(role);
export const canApprove = (ref: Ref | null) => !!ref && !ref.passId && APPROVERS.includes(ref.role);

/** Tag used when reporting to Challonge / the engine. */
export const refTag = (ref: Ref) => (ref.playerId ? `ref-${ref.playerId}` : `temp-ref-${ref.passId}`);
