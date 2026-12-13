import "server-only";

import { headers } from "next/headers";
import { cache } from "react";
import type {
  ActiveSessionDTO,
  ConnectedAccountDTO,
  ProfileSecurityData,
} from "@/features/profile/profile.schemas";
import { auth } from "@/lib/auth/auth.server";
import { getCurrentSession } from "@/lib/auth/session.server";

function toIsoString(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

/**
 * Loads the authenticated user's active sessions, connected auth accounts,
 * and OAuth provider availability for `/[locale]/profile`.
 */
export const getProfileSecurityData = cache(
  async (): Promise<ProfileSecurityData> => {
    const [requestHeaders, currentSession] = await Promise.all([
      headers(),
      getCurrentSession(),
    ]);

    if (!currentSession) {
      return {
        sessions: [],
        accounts: [],
        googleOAuthEnabled: false,
      };
    }

    const [rawSessions, rawAccounts] = await Promise.all([
      auth.api.listSessions({ headers: requestHeaders }),
      auth.api.listUserAccounts({ headers: requestHeaders }),
    ]);

    const sessions: ActiveSessionDTO[] = (rawSessions ?? [])
      .map((item) => ({
        id: item.id,
        token: item.token,
        ipAddress: item.ipAddress ?? null,
        userAgent: item.userAgent ?? null,
        createdAt: toIsoString(item.createdAt),
        expiresAt: toIsoString(item.expiresAt),
        isCurrent: item.id === currentSession.session.id,
      }))
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));

    const accounts: ConnectedAccountDTO[] = (rawAccounts ?? []).map((item) => ({
      id: item.id,
      providerId: item.providerId,
      accountId: item.accountId,
      createdAt: toIsoString(item.createdAt),
      scopes: Array.isArray(item.scopes) ? item.scopes : [],
    }));

    const googleOAuthEnabled = Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
    );

    return {
      sessions,
      accounts,
      googleOAuthEnabled,
    };
  },
);
