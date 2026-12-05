import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

const URL = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

/** Session-aware client (reads the signed-in user from cookies). */
export async function sessionClient() {
  const store = await cookies();
  return createServerClient(URL(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a server component: cookies are read-only there, the route handler refreshes them.
        }
      },
    },
    cookieOptions: process.env.AUTH_COOKIE_DOMAIN ? { domain: process.env.AUTH_COOKIE_DOMAIN } : undefined,
  });
}

/** Service-role client for writes. matches / match_players / finish_events are read-only under RLS. */
export function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  return createClient(URL(), key, { auth: { persistSession: false } });
}
