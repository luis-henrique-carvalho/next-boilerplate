import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { account, session, user, verification } from "@/db/schema";
import { loadMessages } from "@/i18n/messages";
import { createAuth } from "@/lib/auth/auth.server";
import { inngest } from "@/lib/inngest/client";
import { USER_WELCOME_EVENT } from "@/lib/inngest/events";
import { logger } from "@/lib/observability/logger.server";
import { resend } from "@/lib/email/resend";
import { DEFAULT_APP_NAME } from "@/lib/shared/app-config";
import { createTestDb } from "@/test-utils/postgres-db";
import {
  resolveLocaleFromRequest,
  sendPasswordResetEmailMessage,
  sendVerificationEmailMessage,
} from "./auth-emails.server";
import {
  clearBeforeUserDeleteHooks,
  registerBeforeUserDeleteHook,
} from "./user-delete-cleanup.server";

function extractQueryParam(urlString: string, key: string): string {
  const url = new URL(urlString);
  const value = url.searchParams.get(key);
  if (!value) {
    throw new Error(`Expected query param "${key}" in URL: ${urlString}`);
  }
  return value;
}

describe("auth-emails.server", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("resolveLocaleFromRequest", () => {
    it("prioritizes referer path locale over cookie and Accept-Language", () => {
      const request = new Request("http://localhost:3000/api/auth/sign-up", {
        headers: {
          referer: "http://localhost:3000/pt-BR/sign-up",
          cookie: "NEXT_LOCALE=en",
          "accept-language": "en-US,en;q=0.9",
        },
      });

      expect(resolveLocaleFromRequest(request)).toBe("pt-BR");
    });

    it("falls back to NEXT_LOCALE cookie when referer has no locale prefix", () => {
      const request = new Request("http://localhost:3000/api/auth/sign-up", {
        headers: {
          referer: "http://localhost:3000/unknown",
          cookie: "theme=dark; NEXT_LOCALE=pt-BR",
          "accept-language": "en-US,en;q=0.9",
        },
      });

      expect(resolveLocaleFromRequest(request)).toBe("pt-BR");
    });

    it("matches Accept-Language header including primary language tags", () => {
      const ptRequest = new Request("http://localhost:3000/api/auth/sign-up", {
        headers: {
          "accept-language": "es-ES;q=0.5, pt;q=0.9, en;q=0.8",
        },
      });
      expect(resolveLocaleFromRequest(ptRequest)).toBe("pt-BR");

      const enRequest = new Request("http://localhost:3000/api/auth/sign-up", {
        headers: {
          "accept-language": "en-US,en;q=0.9,pt-BR;q=0.7",
        },
      });
      expect(resolveLocaleFromRequest(enRequest)).toBe("en");
    });

    it("defaults to en when request is absent or locale is unsupported", () => {
      expect(resolveLocaleFromRequest(undefined)).toBe("en");

      const unsupported = new Request(
        "http://localhost:3000/api/auth/sign-up",
        {
          headers: {
            cookie: "NEXT_LOCALE=fr",
            "accept-language": "fr-FR,fr;q=0.9",
          },
        },
      );
      expect(resolveLocaleFromRequest(unsupported)).toBe("en");
    });
  });

  describe("email delivery and non-production fallback", () => {
    it("logs structured payload cleanly without throwing when RESEND_API_KEY is placeholder", async () => {
      vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");
      const infoSpy = vi.spyOn(logger, "info");
      const sendSpy = vi.spyOn(resend.emails, "send");

      await sendVerificationEmailMessage({
        user: { name: "Ada", email: "ada@example.com" },
        url: "http://localhost:3000/api/auth/verify-email?token=abc",
        request: new Request("http://localhost:3000/api/auth/sign-up", {
          headers: { referer: "http://localhost:3000/pt-BR/sign-up" },
        }),
      });

      expect(sendSpy).not.toHaveBeenCalled();
      expect(infoSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          source: "auth-email",
          type: "verification",
          to: "ada@example.com",
          locale: "pt-BR",
          previewUrl: "http://localhost:3000/api/auth/verify-email?token=abc",
        }),
        expect.any(String),
      );
    });

    it("throws when RESEND_API_KEY is missing in non-localhost production and redacts localhost production token logs", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");
      const infoSpy = vi.spyOn(logger, "info");

      await expect(
        sendVerificationEmailMessage({
          user: { name: "Ada", email: "ada@example.com" },
          url: "https://app.next-boilerplate.example/api/auth/verify-email?token=secret",
        }),
      ).rejects.toThrow(/RESEND_API_KEY/);

      await sendVerificationEmailMessage({
        user: { name: "Ada", email: "ada@example.com" },
        url: "http://localhost:3015/api/auth/verify-email?token=secret",
      });

      const loggedPayload = infoSpy.mock.calls[0]?.[0] as
        Record<string, unknown> | undefined;
      expect(loggedPayload).toMatchObject({
        source: "auth-email",
        type: "verification",
        to: "ad***@example.com",
        locale: "en",
      });
      expect(loggedPayload).not.toHaveProperty("url");
      expect(loggedPayload).not.toHaveProperty("previewUrl");
      expect(JSON.stringify(loggedPayload)).not.toContain("secret");
    });

    it("suppresses previewUrl in staging and for non-localhost URLs in test", async () => {
      vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");
      const infoSpy = vi.spyOn(logger, "info");

      vi.stubEnv("NODE_ENV", "staging");
      await sendVerificationEmailMessage({
        user: { name: "Ada", email: "ada@example.com" },
        url: "http://localhost:3000/api/auth/verify-email?token=staging-secret",
      });
      expect(infoSpy.mock.calls[0]?.[0]).not.toHaveProperty("previewUrl");

      vi.stubEnv("NODE_ENV", "test");
      await sendVerificationEmailMessage({
        user: { name: "Ada", email: "ada@example.com" },
        url: "https://staging.next-boilerplate.example/api/auth/verify-email?token=remote-secret",
      });
      expect(infoSpy.mock.calls[1]?.[0]).not.toHaveProperty("previewUrl");
    });

    it("sends localized email via Resend when live key is configured and throws on Resend error", async () => {
      vi.stubEnv("RESEND_API_KEY", "re_live_test_key_123");
      const sendSpy = vi
        .spyOn(resend.emails, "send")
        .mockResolvedValueOnce({
          data: { id: "email_1" },
          error: null,
          headers: null,
        })
        .mockResolvedValueOnce({
          data: null,
          error: {
            name: "validation_error",
            message: "Invalid sender",
            statusCode: 400,
          },
          headers: null,
        });

      await sendPasswordResetEmailMessage({
        user: { name: "Grace", email: "grace@example.com" },
        url: "http://localhost:3000/reset-password?token=reset123",
        request: new Request(
          "http://localhost:3000/api/auth/request-password-reset",
          {
            headers: { cookie: "NEXT_LOCALE=pt-BR" },
          },
        ),
      });

      expect(sendSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "grace@example.com",
          subject: expect.stringMatching(/redefin|senha/i),
          html: expect.stringContaining("reset123"),
          text: expect.stringContaining("reset123"),
        }),
      );

      await expect(
        sendPasswordResetEmailMessage({
          user: { name: "Grace", email: "grace@example.com" },
          url: "http://localhost:3000/reset-password?token=reset123",
        }),
      ).rejects.toThrow(/Invalid sender/);
    });

    it("loads verification and password-reset copy from messages/<locale>/auth.json including fallback recipient", async () => {
      vi.stubEnv("RESEND_API_KEY", "re_live_test_key_123");
      const sendSpy = vi.spyOn(resend.emails, "send").mockResolvedValue({
        data: { id: "email_catalog" },
        error: null,
        headers: null,
      });

      const [enMessages, ptBrMessages] = await Promise.all([
        loadMessages("en"),
        loadMessages("pt-BR"),
      ]);

      await sendVerificationEmailMessage({
        user: { name: "   ", email: "blank@example.com" },
        url: "http://localhost:3000/api/auth/verify-email?token=t1",
      });

      expect(sendSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          subject: enMessages.Auth.emails.verification.subject.replaceAll(
            "{appName}",
            DEFAULT_APP_NAME,
          ),
          html: expect.stringContaining(
            `Hi ${enMessages.Auth.emails.fallbackRecipient},`,
          ),
          text: expect.stringContaining(
            enMessages.Auth.emails.verification.body.replaceAll(
              "{appName}",
              DEFAULT_APP_NAME,
            ),
          ),
        }),
      );

      await sendPasswordResetEmailMessage({
        user: { name: "Ada <Admin>", email: "ada@example.com" },
        url: "http://localhost:3000/reset-password?token=t2",
        request: new Request(
          "http://localhost:3000/api/auth/request-password-reset",
          {
            headers: { cookie: "NEXT_LOCALE=pt-BR" },
          },
        ),
      });

      expect(sendSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          subject: ptBrMessages.Auth.emails.passwordReset.subject.replaceAll(
            "{appName}",
            DEFAULT_APP_NAME,
          ),
          html: expect.stringContaining("Olá, Ada &lt;Admin&gt;,"),
          text: expect.stringContaining(
            ptBrMessages.Auth.emails.passwordReset.footer.replaceAll(
              "{appName}",
              DEFAULT_APP_NAME,
            ),
          ),
        }),
      );
    });
  });
});

describe("Better Auth PostgreSQL integration", () => {
  let ctx: ReturnType<typeof createTestDb> | undefined;
  const createdEmails: string[] = [];

  beforeAll(() => {
    ctx = createTestDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    if (!ctx) return;
    for (const email of createdEmails) {
      await ctx.db.delete(user).where(eq(user.email, email));
      await ctx.db
        .delete(verification)
        .where(eq(verification.identifier, email));
    }
    await ctx.cleanup();
  });

  it("enforces email verification on sign-up, blocks unverified sign-in, and unlocks sign-in after verification", async () => {
    if (!ctx) throw new Error("Test DB not initialized");

    vi.stubEnv("RESEND_API_KEY", "re_live_test_key");
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-with-at-least-32-characters");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

    const sentEmails: Array<{ to: string; subject: string; html: string }> = [];
    vi.spyOn(resend.emails, "send").mockImplementation(async (payload) => {
      sentEmails.push({
        to: Array.isArray(payload.to) ? payload.to[0] : payload.to,
        subject: payload.subject ?? "",
        html: payload.html ?? "",
      });
      return { data: { id: "email_test" }, error: null, headers: null };
    });

    const auth = createAuth(ctx.db);
    const email = `verify-flow-${randomUUID()}@example.com`;
    const password = "StrongPassword123!";
    createdEmails.push(email);

    const signUpResponse = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          referer: "http://localhost:3000/pt-BR/sign-up",
        },
        body: JSON.stringify({
          name: "Ada Lovelace",
          email,
          password,
        }),
      }),
    );

    expect(signUpResponse.ok).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.to).toBe(email);
    expect(sentEmails[0]?.subject).toMatch(/verifique/i);

    const [createdUser] = await ctx.db
      .select()
      .from(user)
      .where(eq(user.email, email));
    expect(createdUser?.emailVerified).toBe(false);

    const createdAccounts = await ctx.db
      .select()
      .from(account)
      .where(eq(account.userId, createdUser!.id));
    expect(createdAccounts).toHaveLength(1);
    expect(createdAccounts[0]?.providerId).toBe("credential");

    const signUpUrlMatch = sentEmails[0]?.html.match(/href="([^"]+)"/);
    expect(signUpUrlMatch?.[1]).toBeTruthy();
    expect(extractQueryParam(signUpUrlMatch![1]!, "token")).toBeTruthy();

    // Unverified sign-in must fail with EMAIL_NOT_VERIFIED and trigger sendOnSignIn email
    await expect(
      auth.api.signInEmail({
        body: { email, password },
      }),
    ).rejects.toMatchObject({
      body: { code: "EMAIL_NOT_VERIFIED" },
    });

    expect(sentEmails).toHaveLength(2);
    const urlMatch = sentEmails[1]?.html.match(/href="([^"]+)"/);
    expect(urlMatch?.[1]).toBeTruthy();
    const token = extractQueryParam(urlMatch![1]!, "token");

    const verified = await auth.api.verifyEmail({
      query: { token },
    });
    expect(verified?.status).toBe(true);

    const [verifiedUser] = await ctx.db
      .select()
      .from(user)
      .where(eq(user.email, email));
    expect(verifiedUser?.emailVerified).toBe(true);

    const signedIn = await auth.api.signInEmail({
      body: { email, password },
    });
    expect(signedIn.user.email).toBe(email);
    expect(signedIn.token).toBeTruthy();
  });

  it("resets password via token, revokes existing sessions, and rejects old password", async () => {
    if (!ctx) throw new Error("Test DB not initialized");

    vi.stubEnv("RESEND_API_KEY", "re_live_test_key");
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-with-at-least-32-characters");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

    const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
    vi.spyOn(resend.emails, "send").mockImplementation(async (payload) => {
      sentEmails.push({
        to: Array.isArray(payload.to) ? payload.to[0] : payload.to,
        subject: payload.subject ?? "",
        text: payload.text ?? "",
      });
      return { data: { id: "email_reset" }, error: null, headers: null };
    });

    const auth = createAuth(ctx.db);
    const email = `reset-flow-${randomUUID()}@example.com`;
    const oldPassword = "OldPassword123!";
    const newPassword = "NewPassword456!";
    createdEmails.push(email);

    const signUpResult = await auth.api.signUpEmail({
      body: { name: "Grace Hopper", email, password: oldPassword },
    });

    // Verify user directly so we can create an active session before reset
    const verifyMatch = sentEmails[0]?.text.match(/https?:\/\/\S+/);
    expect(verifyMatch?.[0]).toBeTruthy();
    await auth.api.verifyEmail({
      query: { token: extractQueryParam(verifyMatch![0]!, "token") },
    });

    await auth.api.signInEmail({
      body: { email, password: oldPassword },
    });

    const activeSessionsBefore = await ctx.db
      .select()
      .from(session)
      .where(eq(session.userId, signUpResult.user.id));
    expect(activeSessionsBefore.length).toBeGreaterThanOrEqual(1);

    const resetRequestResponse = await auth.handler(
      new Request("http://localhost:3000/api/auth/request-password-reset", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: "NEXT_LOCALE=en",
        },
        body: JSON.stringify({
          email,
          redirectTo: "/en/reset-password",
        }),
      }),
    );
    expect(resetRequestResponse.ok).toBe(true);
    expect(sentEmails).toHaveLength(2);
    expect(sentEmails[1]?.subject).toMatch(/reset|password/i);

    const resetUrlMatch = sentEmails[1]?.text.match(/https?:\/\/\S+/);
    expect(resetUrlMatch?.[0]).toBeTruthy();
    const resetToken = new URL(resetUrlMatch![0]!).pathname.split("/").pop();
    expect(resetToken).toBeTruthy();

    const verificationRows = await ctx.db
      .select()
      .from(verification)
      .where(eq(verification.identifier, `reset-password:${resetToken}`));
    expect(verificationRows).toHaveLength(1);
    expect(verificationRows[0]?.value).toBe(signUpResult.user.id);

    await auth.api.resetPassword({
      body: { newPassword, token: resetToken },
    });

    const sessionsAfterReset = await ctx.db
      .select()
      .from(session)
      .where(eq(session.userId, signUpResult.user.id));
    expect(sessionsAfterReset).toHaveLength(0);

    await expect(
      auth.api.signInEmail({
        body: { email, password: oldPassword },
      }),
    ).rejects.toMatchObject({
      body: { code: "INVALID_EMAIL_OR_PASSWORD" },
    });

    const signedInNew = await auth.api.signInEmail({
      body: { email, password: newPassword },
    });
    expect(signedInNew.user.email).toBe(email);
  });

  it("initializes trusted account linking and nextCookies plugin, and registers Google OAuth only when credentials exist", () => {
    if (!ctx) throw new Error("Test DB not initialized");

    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");

    const withoutGoogle = createAuth(ctx.db);
    expect(withoutGoogle.options.socialProviders?.google).toBeUndefined();
    expect(withoutGoogle.options.account?.accountLinking).toEqual({
      enabled: true,
      trustedProviders: ["google"],
    });
    expect(withoutGoogle.options.plugins?.map((plugin) => plugin.id)).toContain(
      "next-cookies",
    );
    expect(withoutGoogle.options.plugins?.at(-1)?.id).toBe("next-cookies");

    vi.stubEnv("GOOGLE_CLIENT_ID", "google-client-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-client-secret");

    const withGoogle = createAuth(ctx.db);
    expect(withGoogle.options.socialProviders?.google).toEqual({
      clientId: "google-client-id",
      clientSecret: "google-client-secret",
    });
  });

  it("aborts user deletion when a registered beforeDelete hook rejects and cascades removal when hooks succeed", async () => {
    if (!ctx) throw new Error("Test DB not initialized");

    clearBeforeUserDeleteHooks();

    vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-for-delete-user-0123456789");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

    let verificationUrl = "";
    vi.spyOn(logger, "info").mockImplementation(((payload: unknown) => {
      if (
        typeof payload === "object" &&
        payload !== null &&
        "previewUrl" in payload &&
        typeof payload.previewUrl === "string"
      ) {
        verificationUrl = payload.previewUrl;
      }
    }) as typeof logger.info);

    const auth = createAuth(ctx.db);
    const email = `delete-${randomUUID()}@example.com`;
    const password = "DeleteMePassword123!";

    const signUpResult = await auth.api.signUpEmail({
      body: {
        name: "Grace Hopper",
        email,
        password,
      },
    });
    const userId = signUpResult.user.id;

    const token = extractQueryParam(verificationUrl, "token");
    await auth.api.verifyEmail({ query: { token } });

    const signInResponse = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(signInResponse.ok).toBe(true);
    const setCookie = signInResponse.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();

    const unregisterFailing = registerBeforeUserDeleteHook(
      "stripe-billing",
      async () => {
        throw new Error("Stripe API unavailable");
      },
    );

    const failedDeleteResponse = await auth.handler(
      new Request("http://localhost:3000/api/auth/delete-user", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: setCookie!,
        },
        body: JSON.stringify({ password }),
      }),
    );
    expect(failedDeleteResponse.ok).toBe(false);

    const survivingUsers = await ctx.db
      .select()
      .from(user)
      .where(eq(user.id, userId));
    expect(survivingUsers).toHaveLength(1);

    unregisterFailing();

    const cleanedUserIds: string[] = [];
    const unregisterSuccess = registerBeforeUserDeleteHook(
      "stripe-billing",
      async (targetUser) => {
        cleanedUserIds.push(targetUser.id);
      },
    );

    const successDeleteResponse = await auth.handler(
      new Request("http://localhost:3000/api/auth/delete-user", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: setCookie!,
        },
        body: JSON.stringify({ password }),
      }),
    );
    expect(successDeleteResponse.ok).toBe(true);
    expect(cleanedUserIds).toEqual([userId]);

    const [deletedUsers, deletedSessions, deletedAccounts] = await Promise.all([
      ctx.db.select().from(user).where(eq(user.id, userId)),
      ctx.db.select().from(session).where(eq(session.userId, userId)),
      ctx.db.select().from(account).where(eq(account.userId, userId)),
    ]);

    expect(deletedUsers).toHaveLength(0);
    expect(deletedSessions).toHaveLength(0);
    expect(deletedAccounts).toHaveLength(0);

    unregisterSuccess();
    clearBeforeUserDeleteHooks();
  });

  it("dispatches app/user.welcome after email verification and on verified OAuth user creation without blocking auth if inngest.send rejects", async () => {
    if (!ctx) throw new Error("Test DB not initialized");

    vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-for-welcome-hook-0123456789");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

    let verificationUrl = "";
    vi.spyOn(logger, "info").mockImplementation(((payload: unknown) => {
      if (
        typeof payload === "object" &&
        payload !== null &&
        "previewUrl" in payload &&
        typeof payload.previewUrl === "string"
      ) {
        verificationUrl = payload.previewUrl;
      }
    }) as typeof logger.info);
    const warnSpy = vi.spyOn(logger, "warn");
    const inngestSendSpy = vi
      .spyOn(inngest, "send")
      .mockResolvedValueOnce({ ids: ["evt_1"] } as never)
      .mockRejectedValueOnce(new Error("Inngest dev server offline"));

    const auth = createAuth(ctx.db);
    const email = `welcome-verify-${randomUUID()}@example.com`;
    createdEmails.push(email);

    await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          referer: "http://localhost:3000/pt-BR/sign-up",
        },
        body: JSON.stringify({
          name: "Ada Lovelace",
          email,
          password: "StrongPassword123!",
        }),
      }),
    );

    expect(inngestSendSpy).not.toHaveBeenCalled();

    const token = extractQueryParam(verificationUrl, "token");
    const verifyResponse = await auth.handler(
      new Request(
        `http://localhost:3000/api/auth/verify-email?token=${encodeURIComponent(token)}`,
        {
          method: "GET",
          headers: {
            cookie: "NEXT_LOCALE=pt-BR",
          },
        },
      ),
    );
    expect(verifyResponse.ok).toBe(true);

    expect(inngestSendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: USER_WELCOME_EVENT,
        data: expect.objectContaining({
          email,
          name: "Ada Lovelace",
          locale: "pt-BR",
        }),
      }),
    );

    // Verified OAuth-like user creation triggers welcome hook even if inngest.send rejects
    const oauthEmail = `welcome-oauth-${randomUUID()}@example.com`;
    createdEmails.push(oauthEmail);

    const internalAdapter = (await auth.$context).internalAdapter;
    const oauthUser = await internalAdapter.createUser(
      {
        email: oauthEmail,
        name: "OAuth User",
        emailVerified: true,
      },
      { method: "oauth" },
    );
    expect(oauthUser.email).toBe(oauthEmail);
    expect(inngestSendSpy).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: expect.any(Error),
        source: "auth",
        userId: oauthUser.id,
        event: USER_WELCOME_EVENT,
      }),
      "Failed to enqueue welcome email job",
    );
  });
});
