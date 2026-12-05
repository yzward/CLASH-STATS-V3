import { requireRef } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * CSP tournaments with a bracket (Challonge or Clash Engine), from a few days ago to six weeks out,
 * grouped by organisation (tournaments.org_id, else the parent event's event_organisations row).
 */
export async function GET() {
  try {
    await requireRef();
    const db = adminClient();
    const day = (d: number) => new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10);
    const { data: ts, error } = await db
      .from('tournaments')
      .select('id, name, held_at, status, challonge_id, bracket_engine_id, org_id, event_id')
      .is('deleted_at', null)
      .or('challonge_id.not.is.null,bracket_engine_id.not.is.null')
      .gte('held_at', day(-4))
      .lte('held_at', day(45))
      .order('held_at')
      .limit(80);
    if (error) throw error;

    const eventIds = [...new Set((ts ?? []).map((t) => t.event_id).filter(Boolean))];
    const { data: links } = eventIds.length
      ? await db.from('event_organisations').select('event_id, org_id').in('event_id', eventIds)
      : { data: [] as { event_id: string; org_id: string }[] };
    const orgOfEvent = new Map((links ?? []).map((l) => [l.event_id, l.org_id]));

    const events = (ts ?? []).map((t) => ({
      key: t.bracket_engine_id ? `e:${t.bracket_engine_id}` : String(t.challonge_id),
      name: t.name,
      heldAt: t.held_at,
      status: t.status,
      orgId: t.org_id ?? (t.event_id ? orgOfEvent.get(t.event_id) : null) ?? null,
    }));

    const orgIds = [...new Set(events.map((e) => e.orgId).filter(Boolean))] as string[];
    const { data: orgs } = orgIds.length
      ? await db.from('organisations').select('id, name, logo_url, brand_color, regions(name)').in('id', orgIds)
      : { data: [] };
    return Response.json({
      events,
      orgs: (orgs ?? []).map((o) => ({
        id: o.id, name: o.name, logo: o.logo_url, colour: o.brand_color,
        region: (o as unknown as { regions: { name: string } | null }).regions?.name ?? null,
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
