import { currentRef } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ref = await currentRef();
    const p = ref?.perms;
    return Response.json({
      ref: ref && { playerId: ref.playerId, name: ref.name, role: ref.role, pass: !!ref.passId },
      allowed: !!p?.score,
      canSync: !!p?.sync,
      canExport: !!p?.export,
      canApprove: !!p?.approve && !ref?.passId,
    });
  } catch (e) {
    return Response.json({ ref: null, allowed: false, canSync: false, canExport: false, canApprove: false, error: (e as Error).message });
  }
}
