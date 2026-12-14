import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/types/database";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        // This client only ever does direct server-side signInWithPassword —
        // there's no browser redirect/callback step for it to complete a PKCE
        // handshake through, so PKCE here only left behind orphaned
        // "-code-verifier" cookies without ever producing a real session
        // cookie. Implicit flow matches what this client actually does.
        flowType: "implicit",
      },
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          // Called from a Server Component — safe to ignore if it throws;
          // middleware.ts refreshes the session on every request instead.
          try {
            cookieStore.set({ name, value, ...options });
          } catch {
            /* no-op in Server Components */
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: "", ...options });
          } catch {
            /* no-op in Server Components */
          }
        },
      },
    }
  );
}

/**
 * Service-role client — bypasses RLS entirely. Only ever used inside
 * server-only code (Route Handlers / Server Actions) for the specific
 * operations that intentionally need to cross RLS boundaries: writing
 * notifications/audit_logs on behalf of the system, generating access
 * codes at department-creation time, etc. NEVER imported into anything
 * that ships to the browser.
 */
export function createServiceRoleClient() {
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { cookies: { get: () => undefined, set: () => {}, remove: () => {} } }
  );
}
