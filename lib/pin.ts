import 'server-only';
import { timingSafeEqual } from 'node:crypto';

export function pinOk(req: Request): boolean {
  const expected = process.env.EVENT_PIN;
  if (!expected) return false;
  const got = req.headers.get('x-event-pin') ?? '';
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
