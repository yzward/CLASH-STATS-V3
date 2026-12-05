import { pinOk } from '@/lib/pin';

export async function POST(req: Request) {
  if (!process.env.EVENT_PIN) return Response.json({ ok: false, error: 'EVENT_PIN not configured' }, { status: 503 });
  return pinOk(req) ? Response.json({ ok: true }) : Response.json({ ok: false }, { status: 401 });
}
