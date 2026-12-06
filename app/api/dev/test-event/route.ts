import { requireApprover } from '@/lib/auth';
import { HttpError, errorResponse } from '@/lib/http';
import { call } from '@/lib/providers/challonge';
import { adminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Preview-only: make a private 8-player Challonge bracket plus a linked, unranked CSP tournament to test
 * grab/assign on. Made-up player names, so no real player's stats are touched (results save as needs-sync).
 */
export async function POST() {
  try {
    if (process.env.VERCEL_ENV === 'production') throw new HttpError(404, 'Not found');
    await requireApprover();
    const stamp = new Date().toISOString().slice(0, 16).replace(/\D/g, '');
    const slug = `clashreftest${stamp}`;
    const name = `[TEST] Clash Ref ${new Date().toLocaleString('en-NZ', { timeZone: 'Pacific/Auckland', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`;
    await call('tournaments.json', {
      method: 'POST',
      body: { tournament: { name, url: slug, tournament_type: 'double elimination', private: true, description: 'Clash Ref test bracket. Safe to delete.' } },
    });
    await call(`tournaments/${slug}/participants/bulk_add.json`, {
      method: 'POST',
      body: { participants: ['Test Aroha', 'Test Bryn', 'Test Cody', 'Test Dani', 'Test Eru', 'Test Fia', 'Test Gus', 'Test Hana'].map((n) => ({ name: n })) },
    });
    await call(`tournaments/${slug}/start.json`, { method: 'POST' });
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' });
    const { error } = await adminClient().from('tournaments').insert({
      name, held_at: today, challonge_id: slug, is_ranking_tournament: false, status: 'active', stage1_format: 'double_elim', event_tier: 'casual',
    });
    if (error) throw new HttpError(500, `Bracket made, but the CSP tournament wasn't: ${error.message}`);
    return Response.json({ ok: true, key: slug, name });
  } catch (e) {
    return errorResponse(e);
  }
}
