import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { isAppLocale, routing, type AppLocale } from "@/i18n/routing";

const handleI18nRouting = createMiddleware(routing);

export const PROTECTED_ROUTE_PREFIXES = [
  "/dashboard",
  "/profile",
  "/billing",
] as const;

export const GUEST_ONLY_ROUTES = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
] as const;

export type LocalizedRouteKind = "protected" | "guestOnly" | "public";

export interface LocalizedRouteClassification {
  locale: AppLocale;
  kind: LocalizedRouteKind;
}

function matchesRoutePrefix(subpath: string, prefix: string): boolean {
  return subpath === prefix || subpath.startsWith(`${prefix}/`);
}

/**
 * Classifies a localized pathname into protected, guest-only, or public/hybrid (`/` and `/verify-email`).
 */
export function classifyLocalizedRoute(
  pathname: string,
): LocalizedRouteClassification | null {
  const maybeLocale = pathname.split("/")[1];
  if (!maybeLocale || !isAppLocale(maybeLocale)) {
    return null;
  }

  const localizedSubpath = pathname.slice(`/${maybeLocale}`.length) || "/";

  if (
    PROTECTED_ROUTE_PREFIXES.some((prefix) =>
      matchesRoutePrefix(localizedSubpath, prefix),
    )
  ) {
    return { locale: maybeLocale, kind: "protected" };
  }

  if (
    GUEST_ONLY_ROUTES.some((route) =>
      matchesRoutePrefix(localizedSubpath, route),
    )
  ) {
    return { locale: maybeLocale, kind: "guestOnly" };
  }

  return { locale: maybeLocale, kind: "public" };
}

function withRequestIdHeader(
  response: NextResponse,
  requestId: string,
): NextResponse {
  response.headers.set("x-request-id", requestId);
  return response;
}

/**
 * Combines next-intl locale routing with an optimistic Better Auth session guard
 * and x-request-id correlation header propagation.
 *
 * Only `"protected"` routes without a session cookie are redirected here; `"guestOnly"`
 * redirects are intentionally left to `(auth)/(guest)/layout.tsx`'s authoritative
 * `redirectIfAuthenticated` DAL check to avoid stale-cookie infinite redirect loops.
 */
export function proxy(request: NextRequest) {
  const incomingRequestId = request.headers.get("x-request-id")?.trim();
  const requestId = incomingRequestId || crypto.randomUUID();

  let forwardedRequest = request;
  if (!incomingRequestId) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-request-id", requestId);
    forwardedRequest = new NextRequest(request, { headers: requestHeaders });
  }

  const intlResponse = handleI18nRouting(forwardedRequest);

  if (intlResponse.headers.has("location")) {
    return withRequestIdHeader(intlResponse, requestId);
  }

  const route = classifyLocalizedRoute(request.nextUrl.pathname);
  if (!route || route.kind !== "protected") {
    return withRequestIdHeader(intlResponse, requestId);
  }

  const sessionCookie = getSessionCookie(request);
  if (sessionCookie) {
    return withRequestIdHeader(intlResponse, requestId);
  }

  const callbackUrl = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const signInUrl = new URL(
    `/${route.locale}/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`,
    request.url,
  );
  const redirectResponse = NextResponse.redirect(signInUrl);

  for (const cookie of intlResponse.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }

  return withRequestIdHeader(redirectResponse, requestId);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
