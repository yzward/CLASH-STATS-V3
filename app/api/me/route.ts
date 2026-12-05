import { currentRef, isAllowedRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ref = await currentRef();
    return Response.json({ ref, allowed: ref ? isAllowedRole(ref.role) : false });
  } catch (e) {
    return Response.json({ ref: null, allowed: false, error: (e as Error).message });
  }
}
