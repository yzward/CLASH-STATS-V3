import { requireApprover } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Approve, deny, or revoke a temp/remote ref. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireApprover();
    const { id } = await ctx.params;
    const { action } = (await req.json()) as { action?: string };
    if (action !== 'approve' && action !== 'deny') throw new HttpError(400, 'action must be approve or deny');
    const { data, error } = await adminClient()
      .from('temp_ref_requests')
      .update({ status: action === 'approve' ? 'approved' : 'denied', approved_by: me.playerId, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id, status')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, 'Request not found');
    return Response.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}
