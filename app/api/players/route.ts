import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Player display names for name suggestions in the offline scorer. Names only, same as the public rankings. */
export async function GET() {
  try {
    const { data, error } = await adminClient()
      .from('players')
      .select('display_name')
      .is('deleted_at', null)
      .or('archived.is.null,archived.eq.false')
      .limit(5000);
    if (error) throw error;
    const names = [...new Set((data ?? []).map((r) => (r.display_name as string | null)?.trim()).filter(Boolean))].sort();
    return Response.json({ names }, { headers: { 'Cache-Control': 'public, s-maxage=600' } });
  } catch (e) {
    return Response.json({ names: [], error: (e as Error).message }, { status: 500 });
  }
}
