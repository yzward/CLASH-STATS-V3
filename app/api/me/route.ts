import { canApprove, canSync, currentRef, isAllowedRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ref = await currentRef();
    return Response.json({
      ref: ref && { playerId: ref.playerId, name: ref.name, role: ref.role, pass: !!ref.passId },
      allowed: ref ? isAllowedRole(ref.role) : false,
      canApprove: canApprove(ref),
      canSync: canSync(ref),
    });
  } catch (e) {
    return Response.json({ ref: null, allowed: false, canApprove: false, canSync: false, error: (e as Error).message });
  }
}
