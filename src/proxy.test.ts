import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { isAppLocale, type AppLocale } from "@/i18n/routing";

vi.mock("next-intl/middleware", () => ({
  default:
    (routingConfig: {
      locales: readonly AppLocale[];
      defaultLocale: AppLocale;
    }) =>
    (request: NextRequest) => {
      const { pathname, search } = request.nextUrl;
      const maybeLocale = pathname.split("/")[1];
      if (!maybeLocale || !isAppLocale(maybeLocale)) {
        const acceptLang = request.headers.get("accept-language") ?? "";
        const targetLocale = acceptLang.toLowerCase().includes("pt")
          ? "pt-BR"
          : routingConfig.defaultLocale;
        const localizedPath = pathname === "/" ? "" : pathname;
        return NextResponse.redirect(
          new URL(`/${targetLocale}${localizedPath}${search}`, request.url),
        );
      }

      const response = NextResponse.next({
        request: { headers: request.headers },
      });
      response.cookies.set("NEXT_LOCALE", maybeLocale);
      return response;
    },
}));

import {
  classifyLocalizedRoute,
  GUEST_ONLY_ROUTES,
  PROTECTED_ROUTE_PREFIXES,
  proxy,
} from "./proxy";

function buildRequest(
  path: string,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(new URL(path, "http://localhost:3000"), { headers });
}

describe("classifyLocalizedRoute", () => {
  it("exposes explicit protected and guest-only route groups", () => {
    expect(PROTECTED_ROUTE_PREFIXES).toEqual([
      "/dashboard",
      "/profile",
      "/billing",
    ]);
    expect(GUEST_ONLY_ROUTES).toEqual([
      "/sign-in",
      "/sign-up",
      "/forgot-password",
      "/reset-password",
    ]);
  });

  it("classifies protected routes and subpaths", () => {
    expect(classifyLocalizedRoute("/en/dashboard")).toEqual({
      locale: "en",
      kind: "protected",
    });
    expect(classifyLocalizedRoute("/pt-BR/dashboard/notes")).toEqual({
      locale: "pt-BR",
      kind: "protected",
    });
    expect(classifyLocalizedRoute("/en/billing")).toEqual({
      locale: "en",
      kind: "protected",
    });
    expect(classifyLocalizedRoute("/pt-BR/billing")).toEqual({
      locale: "pt-BR",
      kind: "protected",
    });
  });

  it("classifies guest-only auth routes", () => {
    expect(classifyLocalizedRoute("/en/sign-in")).toEqual({
      locale: "en",
      kind: "guestOnly",
    });
    expect(classifyLocalizedRoute("/pt-BR/sign-up")).toEqual({
      locale: "pt-BR",
      kind: "guestOnly",
    });
    expect(classifyLocalizedRoute("/en/forgot-password")).toEqual({
      locale: "en",
      kind: "guestOnly",
    });
    expect(classifyLocalizedRoute("/pt-BR/reset-password")).toEqual({
      locale: "pt-BR",
      kind: "guestOnly",
    });
  });

  it("classifies landing and /verify-email as public routes", () => {
    expect(classifyLocalizedRoute("/en")).toEqual({
      locale: "en",
      kind: "public",
    });
    expect(classifyLocalizedRoute("/pt-BR/")).toEqual({
      locale: "pt-BR",
      kind: "public",
    });
    expect(classifyLocalizedRoute("/en/verify-email")).toEqual({
      locale: "en",
      kind: "public",
    });
    expect(classifyLocalizedRoute("/pt-BR/verify-email")).toEqual({
      locale: "pt-BR",
      kind: "public",
    });
  });

  it("returns null for unlocalized paths", () => {
    expect(classifyLocalizedRoute("/dashboard")).toBeNull();
    expect(classifyLocalizedRoute("/verify-email")).toBeNull();
    expect(classifyLocalizedRoute("/fr/dashboard")).toBeNull();
  });
});

describe("proxy", () => {
  it("redirects unlocalized /dashboard requests to the localized path first", () => {
    const response = proxy(
      buildRequest("/dashboard", { "accept-language": "en-US,en;q=0.9" }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/en/dashboard",
    );
  });

  it("redirects /en/dashboard without session cookie to /en/sign-in with callbackUrl", () => {
    const response = proxy(buildRequest("/en/dashboard"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/en/sign-in?callbackUrl=%2Fen%2Fdashboard",
    );
    expect(response.cookies.get("NEXT_LOCALE")?.value).toBe("en");
  });

  it("redirects /pt-BR/dashboard and subpaths without session cookie to /pt-BR/sign-in with callbackUrl", () => {
    const rootResponse = proxy(buildRequest("/pt-BR/dashboard"));
    expect(rootResponse.status).toBe(307);
    expect(rootResponse.headers.get("location")).toBe(
      "http://localhost:3000/pt-BR/sign-in?callbackUrl=%2Fpt-BR%2Fdashboard",
    );
    expect(rootResponse.cookies.get("NEXT_LOCALE")?.value).toBe("pt-BR");

    const subpathResponse = proxy(
      buildRequest("/pt-BR/dashboard/notes?view=recent"),
    );
    expect(subpathResponse.status).toBe(307);
    expect(subpathResponse.headers.get("location")).toBe(
      "http://localhost:3000/pt-BR/sign-in?callbackUrl=%2Fpt-BR%2Fdashboard%2Fnotes%3Fview%3Drecent",
    );
  });

  it("allows /en/dashboard through when Better Auth session cookie is present", () => {
    const response = proxy(
      buildRequest("/en/dashboard", {
        cookie: "better-auth.session_token=test-token.signature",
      }),
    );

    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
  });

  it("allows /en/sign-in through both without and with a session cookie", () => {
    const unauthenticated = proxy(buildRequest("/en/sign-in"));
    expect(unauthenticated.headers.get("location")).toBeNull();
    expect(unauthenticated.status).toBe(200);

    const withStaleCookie = proxy(
      buildRequest("/en/sign-in", {
        cookie: "better-auth.session_token=stale-token",
      }),
    );
    expect(withStaleCookie.headers.get("location")).toBeNull();
    expect(withStaleCookie.status).toBe(200);
  });

  it("allows guest-only and /verify-email routes through regardless of session cookie", () => {
    for (const path of [
      "/en/sign-up",
      "/pt-BR/forgot-password",
      "/en/reset-password",
      "/en/verify-email",
      "/pt-BR/verify-email",
    ]) {
      const response = proxy(
        buildRequest(path, {
          cookie: "better-auth.session_token=test-token",
        }),
      );
      expect(response.headers.get("location")).toBeNull();
      expect(response.status).toBe(200);
    }
  });

  it("generates x-request-id when absent and forwards it on request and response", () => {
    const response = proxy(buildRequest("/en/sign-in"));
    const requestId = response.headers.get("x-request-id");

    expect(requestId).toBeTruthy();
    expect(response.headers.get("x-middleware-request-x-request-id")).toBe(
      requestId,
    );
  });

  it("preserves incoming x-request-id across pass-through, locale redirect, and auth redirect", () => {
    const passThrough = proxy(
      buildRequest("/en/sign-in", { "x-request-id": "req-pass-1" }),
    );
    expect(passThrough.headers.get("x-request-id")).toBe("req-pass-1");
    expect(passThrough.headers.get("x-middleware-request-x-request-id")).toBe(
      "req-pass-1",
    );

    const localeRedirect = proxy(
      buildRequest("/dashboard", { "x-request-id": "req-locale-2" }),
    );
    expect(localeRedirect.status).toBe(307);
    expect(localeRedirect.headers.get("x-request-id")).toBe("req-locale-2");

    const authRedirect = proxy(
      buildRequest("/pt-BR/dashboard", { "x-request-id": "req-auth-3" }),
    );
    expect(authRedirect.status).toBe(307);
    expect(authRedirect.headers.get("x-request-id")).toBe("req-auth-3");
    expect(authRedirect.cookies.get("NEXT_LOCALE")?.value).toBe("pt-BR");
  });
});
