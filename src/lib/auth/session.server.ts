import "server-only";

import { headers } from "next/headers";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { auth } from "./auth.server";
import type { SessionDTO } from "./session.types";

export type { SessionDTO, SessionRecord, SessionUser } from "./session.types";

/**
 * Reads and normalizes the current Better Auth session for the active request.
 */
export const getCurrentSession = cache(async (): Promise<SessionDTO | null> => {
  const result = await auth.api.getSession({
    headers: await headers(),
  });

  if (!result?.user || !result?.session) {
    return null;
  }

  return {
    user: {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
      emailVerified: result.user.emailVerified,
      image: result.user.image ?? null,
    },
    session: {
      id: result.session.id,
      expiresAt:
        result.session.expiresAt instanceof Date
          ? result.session.expiresAt
          : new Date(result.session.expiresAt),
    },
  };
});

/**
 * Enforces an authenticated session in Server Components, redirecting unauthenticated callers to sign-in.
 */
export async function requireAuthenticatedSession(
  locale: AppLocale,
): Promise<SessionDTO> {
  const currentSession = await getCurrentSession();
  if (!currentSession) {
    return redirect({ href: "/sign-in", locale });
  }

  return currentSession;
}

/**
 * Redirects authenticated callers away from guest-only pages to the localized dashboard.
 */
export async function redirectIfAuthenticated(
  locale: AppLocale,
): Promise<void> {
  const currentSession = await getCurrentSession();
  if (currentSession) {
    redirect({ href: "/dashboard", locale });
  }
}
