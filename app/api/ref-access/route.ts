import { cookies } from 'next/headers';
import { PASS_COOKIE, PASS_HOURS } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Temp / remote ref access, as in the original V3: type your name, an organiser approves it.
 * Uses CSP's existing temp_ref_requests table. Remote ref = existing CSP player by username
 * (linked_player_id); temp ref = name only.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { name?: string; remote?: boolean };
    const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 40) throw new HttpError(400, body.remote ? 'Enter your CSP username' : 'Enter your name (2 to 40 characters)');
    const db = adminClient();
    // Spam guard: one live request per device, and a cap on how many can wait at once.
    const existing = (await cookies()).get(PASS_COOKIE)?.value;
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) {
      const { data: mine } = await db.from('temp_ref_requests').select('status, name, is_remote').eq('session_token', existing).maybeSingle();
      if (mine?.status === 'pending') return Response.json({ status: mine.status, name: mine.name, remote: mine.is_remote });
    }
    const { count } = await db.from('temp_ref_requests').select('id', { count: 'exact', head: true })
      .eq('status', 'pending').gte('created_at', new Date(Date.now() - 3600_000).toISOString());
    if ((count ?? 0) >= 30) throw new HttpError(429, 'Too many ref requests waiting. Ask an organiser to clear them, then try again.');
    // Remote ref: an existing CSP player logging in on the day by username, without their password/Discord.
    let linked: { id: string; display_name: string } | null = null;
    if (body.remote) {
      const like = name.replace(/^@/, '').replace(/[%_\\]/g, '\\$&');
      const { data: byUser } = await db.from('players').select('id, display_name').ilike('username', like).is('deleted_at', null).limit(2);
      const { data: byName } = byUser?.length ? { data: [] } : await db.from('players').select('id, display_name').ilike('display_name', like).is('deleted_at', null).limit(2);
      const found = byUser?.length ? byUser : byName ?? [];
      if (found.length !== 1) throw new HttpError(400, found.length ? 'More than one player has that name. Use your username.' : 'No CSP player with that username. Ask for temp ref access instead.');
      linked = found[0];
    }
    const { data, error } = await db
      .from('temp_ref_requests')
      .insert({ name: linked?.display_name ?? name, is_remote: !!linked, linked_player_id: linked?.id ?? null, status: 'pending' })
      .select('session_token, status, name, is_remote')
      .single();
    if (error) throw error;
    (await cookies()).set(PASS_COOKIE, data.session_token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: (PASS_HOURS + 6) * 3600,
    });
    return Response.json({ status: data.status, name: data.name, remote: data.is_remote });
  } catch (e) {
    return errorResponse(e);
  }
}

/** This device's request, if any. */
export async function GET() {
  try {
    const token = (await cookies()).get(PASS_COOKIE)?.value;
    if (!token) return Response.json({ status: null });
    const { data } = await adminClient()
      .from('temp_ref_requests')
      .select('status, name, is_remote, updated_at')
      .eq('session_token', token)
      .maybeSingle();
    if (!data) return Response.json({ status: null });
    const expired = data.status === 'approved' && Date.now() - new Date(data.updated_at).getTime() > PASS_HOURS * 3600_000;
    return Response.json({ status: expired ? 'expired' : data.status, name: data.name, remote: data.is_remote });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Sign out / cancel. A pending request is withdrawn (marked denied). */
export async function DELETE() {
  try {
    const store = await cookies();
    const token = store.get(PASS_COOKIE)?.value;
    if (token) {
      await adminClient().from('temp_ref_requests').update({ status: 'denied', updated_at: new Date().toISOString() })
        .eq('session_token', token).eq('status', 'pending');
    }
    store.delete(PASS_COOKIE);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
