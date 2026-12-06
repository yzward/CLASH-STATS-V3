import { requireRef } from '@/lib/auth';
import { holderKey, holdsFor } from '@/lib/holds';
import { errorResponse } from '@/lib/http';
import { getEventCached } from '@/lib/providers';
import { eventRules } from '@/lib/rules';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const ref = await requireRef(); // online brackets are for refs, organisers and approved temp/remote refs
    const ev = await getEventCached((await ctx.params).id);
    // Holds are read fresh every poll: they change faster than the bracket.
    const [holds, r] = await Promise.all([holdsFor(ev).catch(() => ({})), eventRules(ev)]);
    // rules are always filled in: refs score with exactly these, organisers change them.
    return Response.json({ ...ev, rules: r.rules, rulesFrom: r.from, stageRules: r.stageRules, signOff: r.signOff, canSaveSettings: r.canSaveSettings, holds, me: holderKey(ref), canAssign: ref.perms.approve && !ref.passId });
  } catch (e) {
    return errorResponse(e);
  }
}
