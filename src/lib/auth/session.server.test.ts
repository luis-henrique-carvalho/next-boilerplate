import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockHeaders = vi.fn(async () => new Headers());
vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
}));

const mockRedirect = vi.fn((args: { href: string; locale: string }) => {
  throw new Error(`NEXT_REDIRECT:${args.locale}:${args.href}`);
});
vi.mock("@/i18n/navigation", () => ({
  redirect: (args: { href: string; locale: string }) => mockRedirect(args),
}));

const mockGetSession = vi.fn();
vi.mock("@/lib/auth/auth.server", () => ({
  auth: {
    api: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
  },
}));

import {
  getCurrentSession,
  redirectIfAuthenticated,
  requireAuthenticatedSession,
} from "./session.server";

describe("session.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns mapped SessionDTO when Better Auth session exists", async () => {
    const expiresAt = new Date("2030-01-01T00:00:00.000Z");
    mockGetSession.mockResolvedValueOnce({
      user: {
        id: "usr_1",
        name: "Ada Lovelace",
        email: "ada@example.com",
        emailVerified: true,
        image: undefined,
      },
      session: {
        id: "sess_1",
        expiresAt,
      },
    });

    const result = await getCurrentSession();

    expect(result).toEqual({
      user: {
        id: "usr_1",
        name: "Ada Lovelace",
        email: "ada@example.com",
        emailVerified: true,
        image: null,
      },
      session: {
        id: "sess_1",
        expiresAt,
      },
    });
  });

  it("returns null when Better Auth returns no session", async () => {
    mockGetSession.mockResolvedValueOnce(null);

    await expect(getCurrentSession()).resolves.toBeNull();
  });

  it("redirects unauthenticated callers in requireAuthenticatedSession", async () => {
    mockGetSession.mockResolvedValueOnce(null);

    await expect(requireAuthenticatedSession("pt-BR")).rejects.toThrow(
      "NEXT_REDIRECT:pt-BR:/sign-in",
    );
    expect(mockRedirect).toHaveBeenCalledWith({
      href: "/sign-in",
      locale: "pt-BR",
    });
  });

  it("returns the active session in requireAuthenticatedSession when authenticated", async () => {
    const expiresAt = new Date("2030-01-01T00:00:00.000Z");
    mockGetSession.mockResolvedValueOnce({
      user: {
        id: "usr_2",
        name: "Grace Hopper",
        email: "grace@example.com",
        emailVerified: true,
        image: "https://example.com/avatar.png",
      },
      session: {
        id: "sess_2",
        expiresAt,
      },
    });

    const sessionDto = await requireAuthenticatedSession("en");

    expect(sessionDto.user.email).toBe("grace@example.com");
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("redirects authenticated callers to dashboard in redirectIfAuthenticated", async () => {
    mockGetSession.mockResolvedValueOnce({
      user: {
        id: "usr_3",
        name: "Katherine Johnson",
        email: "katherine@example.com",
        emailVerified: true,
        image: null,
      },
      session: {
        id: "sess_3",
        expiresAt: "2030-01-01T00:00:00.000Z",
      },
    });

    await expect(redirectIfAuthenticated("pt-BR")).rejects.toThrow(
      "NEXT_REDIRECT:pt-BR:/dashboard",
    );
    expect(mockRedirect).toHaveBeenCalledWith({
      href: "/dashboard",
      locale: "pt-BR",
    });
  });

  it("allows unauthenticated callers through redirectIfAuthenticated", async () => {
    mockGetSession.mockResolvedValueOnce(null);

    await expect(redirectIfAuthenticated("en")).resolves.toBeUndefined();
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
