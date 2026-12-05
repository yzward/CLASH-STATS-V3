import 'server-only';
import { HttpError } from './http';
import { adminClient, sessionClient } from './supabase/server';

export interface Ref {
  userId: string;
  playerId: string;
  name: string;
  role: string;
}

const ALLOWED = (process.env.REF_ROLES ?? 'referee,ops,organiser,admin')
  .split(',')
  .map((s) => s.trim().toLowerCase());

/** The signed-in CSP player, if they hold a ref/organiser role. */
export async function currentRef(): Promise<Ref | null> {
  const supabase = await sessionClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: p } = await adminClient()
    .from('players')
    .select('id, display_name, role, role_expires_at')
    .eq('auth_user_id', data.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!p) return null;
  const expired = p.role_expires_at && new Date(p.role_expires_at) < new Date();
  const role = expired ? 'player' : String(p.role ?? 'player').toLowerCase();
  return { userId: data.user.id, playerId: p.id, name: p.display_name, role };
}

export async function requireRef(): Promise<Ref> {
  const ref = await currentRef();
  if (!ref) throw new HttpError(401, 'Sign in to ref matches');
  if (!ALLOWED.includes(ref.role)) throw new HttpError(403, `Your account (${ref.role}) can't ref matches`);
  return ref;
}

export const isAllowedRole = (role: string) => ALLOWED.includes(role);
