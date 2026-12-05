import { PASS_HOURS, requireApprover } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Pending requests, plus passes approved today (so they can be revoked). Organisers only. */
export async function GET() {
  try {
    await requireApprover();
    const since = new Date(Date.now() - PASS_HOURS * 3600_000).toISOString();
    const { data, error } = await adminClient()
      .from('temp_ref_requests')
      .select('id, name, status, is_remote, created_at, updated_at')
      .or(`status.eq.pending,and(status.eq.approved,updated_at.gte.${since})`)
      .gte('created_at', new Date(Date.now() - 2 * 86400_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return Response.json({ requests: data });
  } catch (e) {
    return errorResponse(e);
  }
}
