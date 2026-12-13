import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  resolveLocaleFromRequest,
  sendPasswordResetEmailMessage,
  sendVerificationEmailMessage,
} from "@/features/auth/server/auth-emails.server";
import { runBeforeUserDeleteCleanup } from "@/features/auth/server/user-delete-cleanup.server";
import "@/features/billing/server/billing.server";
import { inngest } from "@/lib/inngest/client";
import { USER_WELCOME_EVENT } from "@/lib/inngest/events";
import { logger } from "@/lib/observability/logger.server";
import { getAppConfig } from "@/lib/shared/app-config";

export type AuthDatabase = typeof db;

function buildSocialProviders() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return undefined;
  }

  return {
    google: {
      clientId,
      clientSecret,
    },
  };
}

async function enqueueWelcomeEmailBestEffort(
  targetUser: { id: string; email: string; name: string },
  request?: Request,
): Promise<void> {
  try {
    await inngest.send({
      id: `user-welcome:${targetUser.id}`,
      name: USER_WELCOME_EVENT,
      data: {
        userId: targetUser.id,
        email: targetUser.email,
        name: targetUser.name,
        locale: resolveLocaleFromRequest(request),
      },
    });
  } catch (error) {
    logger.warn(
      {
        err: error,
        source: "auth",
        userId: targetUser.id,
        event: USER_WELCOME_EVENT,
      },
      "Failed to enqueue welcome email job",
    );
  }
}

async function enqueueWelcomeIfVerified(
  user: { id: string; email: string; name: string; emailVerified: boolean },
  context: { request?: Request | null } | null | undefined,
): Promise<void> {
  if (user.emailVerified) {
    await enqueueWelcomeEmailBestEffort(user, context?.request ?? undefined);
  }
}

/**
 * Creates a configured Better Auth instance bound to the given Drizzle database client.
 */
export function createAuth(database: AuthDatabase = db) {
  return betterAuth({
    appName: getAppConfig().name,
    baseURL:
      process.env.BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3000",
    secret: process.env.BETTER_AUTH_SECRET,
    rateLimit: {
      enabled: process.env.PLAYWRIGHT_TEST !== "1",
    },
    database: drizzleAdapter(database, {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: async ({ user, url }, request) => {
        await sendPasswordResetEmailMessage({ user, url, request });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user, url }, request) => {
        await sendVerificationEmailMessage({ user, url, request });
      },
      afterEmailVerification: async (user, request) => {
        await enqueueWelcomeEmailBestEffort(user, request);
      },
    },
    databaseHooks: {
      user: {
        create: { after: enqueueWelcomeIfVerified },
        update: {
          after: async (user, context) => {
            if (context?.path?.startsWith("/callback/")) {
              await enqueueWelcomeIfVerified(user, context);
            }
          },
        },
      },
    },
    socialProviders: buildSocialProviders(),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
      },
    },
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user, request) => {
          await runBeforeUserDeleteCleanup(
            {
              id: user.id,
              email: user.email,
              name: user.name,
            },
            request,
          );
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export const auth = createAuth();
