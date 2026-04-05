import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PROTECTED_ROUTES = ["/dashboard"];
const SESSION_COOKIE = "better-auth.session_token";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.includes("undefined")) return NextResponse.next();

  const isProtected = PROTECTED_ROUTES.some((r) => pathname.startsWith(r));
  if (!isProtected) return NextResponse.next();

  const sessionToken = request.cookies.get(SESSION_COOKIE)?.value;
  if (!sessionToken) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(url);
  }

  // Validate the session token against Better Auth's session endpoint.
  // BETTER_AUTH_URL is the runtime URL of this Next.js app (e.g. http://localhost:3000).
  // Inside the Kubernetes pod this is a loopback call — fast and reliable.
  try {
    const authBase = process.env.BETTER_AUTH_URL ?? request.nextUrl.origin;
    const res = await fetch(`${authBase}/api/auth/get-session`, {
      headers: { cookie: `${SESSION_COOKIE}=${sessionToken}` },
      cache: "no-store",
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.user) {
        return NextResponse.next();
      }
    }

    // Session token exists but is invalid/expired
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("callbackUrl", pathname);
    const response = NextResponse.redirect(url);
    response.cookies.delete(SESSION_COOKIE);
    return response;
  } catch {
    // Network error (e.g. app not yet ready on cold start) — allow through.
    // The client-side authClient.useSession() will handle the final redirect.
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth).*)"],
};
