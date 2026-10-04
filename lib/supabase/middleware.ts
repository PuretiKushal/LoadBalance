import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/types/database";

export async function updateSession(request: NextRequest) {
  // One response object for the whole request. Every cookie write below
  // mutates this same object — it is never replaced — so if a session spans
  // more than one cookie (Supabase auth commonly does: access + refresh, or
  // chunked JWT parts like "sb-xxx-auth-token.0" / ".1"), all of them survive
  // together instead of only whichever was written last.
  const response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: "", ...options });
          response.cookies.set({ name, value: "", ...options });
        },
      },
    }
  );

  // Refreshing the session is required so Server Components always see a
  // valid (non-expired) token — this is the official Supabase SSR pattern.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, user };
}
