import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

const HOD_ONLY_PREFIXES = ["/dashboard", "/schedule", "/leave", "/optimize", "/reports"];
const FACULTY_ONLY_PREFIXES = ["/my-schedule", "/my-leave", "/copilot", "/coordinator"];
const SHARED_AUTHENTICATED_PREFIXES = ["/settings"];

export async function middleware(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const path = request.nextUrl.pathname;

  const isProtected =
    HOD_ONLY_PREFIXES.some((p) => path.startsWith(p)) ||
    FACULTY_ONLY_PREFIXES.some((p) => path.startsWith(p)) ||
    SHARED_AUTHENTICATED_PREFIXES.some((p) => path.startsWith(p));

  if (isProtected && !user) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  // Role-precision (HOD hitting a faculty-only route or vice versa) is
  // enforced in requireRole() server-side in each page, since that's where
  // we already have the profile loaded — middleware only handles the
  // cheap "logged in at all" check to avoid a DB round-trip on every request.

  return response;
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/schedule/:path*",
    "/leave/:path*",
    "/optimize/:path*",
    "/reports/:path*",
    "/my-schedule/:path*",
    "/my-leave/:path*",
    "/copilot/:path*",
    "/coordinator/:path*",
    "/settings/:path*",
  ],
};
