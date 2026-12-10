import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { primaryPageRedirect, publicOrigin } from "./lib/public-url";
import { trialDenial } from "./lib/instance-trial";
import { isPublicLegalPage } from "./lib/public-legal";
import { temporaryAuthFailure } from "./lib/auth-session";

export async function middleware(request: NextRequest) {
  const primary = primaryPageRedirect(request.url, request.method);
  if (primary) return NextResponse.redirect(primary, 307);
  // Public product metadata contains no account or business data.
  if (request.nextUrl.pathname === "/manifest.webmanifest" && ["GET", "HEAD"].includes(request.method)) return NextResponse.next();
  // Static notices must remain readable without an account or an active trial.
  if (isPublicLegalPage(request.nextUrl.pathname, request.method)) return NextResponse.next();
  const expired = trialDenial(request);
  if (expired) return expired;
  // Each API handler verifies its own current account/record permissions (or
  // webhook/capability/bearer signature). Avoid a second Auth round trip here.
  // Never forward an identity header supplied by the client.
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const response = NextResponse.next({ request });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  // Capability links validate their own tokens. Keep trial validation above.
  if (process.env.MATERIALS_ENABLED === "true" &&
    (/^\/enviar-material\/[A-Za-z0-9_.-]+$/.test(request.nextUrl.pathname) || /^\/api\/public\/materials\/[A-Za-z0-9_.-]+$/.test(request.nextUrl.pathname))) {
    const response=NextResponse.next();
    response.headers.set("Cache-Control","no-store");
    response.headers.set("Referrer-Policy","no-referrer");
    response.headers.set("X-Robots-Tag","noindex, nofollow");
    return response;
  }
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headersToSet = {}) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          Object.entries(headersToSet).forEach(([name, value]) => supabaseResponse.headers.set(name, value));
        },
      },
    }
  );

  // Verify the signature and expiry with the project signing keys. API handlers
  // still fetch the current Auth account and current database permissions.
  const { data: verified, error } = await supabase.auth.getClaims();
  const user = verified?.claims;
  function withSession(response: NextResponse) {
    supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie));
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
    return response;
  }
  if (error && temporaryAuthFailure(error)) return withSession(new NextResponse("Não foi possível validar sua sessão agora. Tente novamente em instantes.", { status: 503, headers: { "Retry-After": "5" } }));

  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname === "/login";
  const isApiAuth = pathname.startsWith("/api/auth");
  // Worker authenticates its own bearer secret, never a browser session.
  const isSocialWorker = pathname === "/api/social/worker" || pathname === "/api/social/analytics/worker" || pathname === "/api/workflows/worker";
  const isPublicWebhook =
    pathname === "/api/webhooks/asaas" ||
    pathname === "/api/webhooks/whatsapp" ||
    pathname === "/api/webhooks/meta/whatsapp";

  if (!isApiAuth && !isPublicWebhook && !isSocialWorker) {
    if (!user && !isLoginPage) {
      const url = new URL(request.nextUrl.pathname + request.nextUrl.search, publicOrigin(request.url));
      url.pathname = "/login";
      return withSession(NextResponse.redirect(url));
    }

    if (user && isLoginPage) {
      const url = new URL(request.nextUrl.pathname + request.nextUrl.search, publicOrigin(request.url));
      url.pathname = "/";
      return withSession(NextResponse.redirect(url));
    }
  }

  if (pathname.startsWith("/api/social/")) supabaseResponse.headers.set("Cache-Control", "private, no-store");
  return withSession(supabaseResponse);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
