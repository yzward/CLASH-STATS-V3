import { cookies } from 'next/headers';
import { PASS_COOKIE, PASS_HOURS } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Temp / remote ref access, as in the original V3: type your name, an organiser approves it.
 * Uses CSP's existing temp_ref_requests table. A name that matches a CSP player is a remote ref
 * (linked to that player); anything else is a temp ref.
 */
export async function POST(req: Request) {
  try {
    const { name: raw } = (await req.json()) as { name?: string };
    const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 40) throw new HttpError(400, 'Enter your name (2 to 40 characters)');
    const db = adminClient();
    const { data: players } = await db
      .from('players')
      .select('id, display_name')
      .ilike('display_name', name.replace(/[%_\\]/g, '\\$&'))
      .is('deleted_at', null)
      .limit(2);
    const linked = players?.length === 1 ? players[0] : null;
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
