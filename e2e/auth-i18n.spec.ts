import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createEmailVerificationToken } from "better-auth/api";
import { and, eq, like } from "drizzle-orm";
import { user, verification } from "../src/db/schema";
import { assertNoHorizontalOverflow, createE2eDb } from "./helpers/e2e-harness";

function resolveBetterAuthSecret(): string {
  if (process.env.BETTER_AUTH_SECRET) {
    return process.env.BETTER_AUTH_SECRET;
  }

  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^BETTER_AUTH_SECRET=(.*)$/);
      if (match) {
        return match[1].trim().replace(/^["']|["']$/g, "");
      }
    }
  }

  throw new Error("BETTER_AUTH_SECRET is not set in environment or .env");
}

test.describe("Auth & i18n end-to-end journeys", () => {
  test.use({ locale: "en-US" });

  const createdEmails: string[] = [];

  test.afterAll(async () => {
    if (createdEmails.length === 0) {
      return;
    }

    const dbCtx = createE2eDb();
    try {
      for (const email of createdEmails) {
        const [existingUser] = await dbCtx.db
          .select({ id: user.id })
          .from(user)
          .where(eq(user.email, email));

        if (existingUser) {
          await dbCtx.db
            .delete(verification)
            .where(eq(verification.value, existingUser.id));
        }

        await dbCtx.db
          .delete(verification)
          .where(eq(verification.identifier, email));
        await dbCtx.db.delete(user).where(eq(user.email, email));
      }
    } finally {
      await dbCtx.cleanup();
    }
  });

  test("routes locales and switches between English and Portuguese", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Turn scattered research into clear thinking",
      }),
    ).toBeVisible();

    await page.getByRole("combobox", { name: "Language" }).click();
    await page.getByRole("option", { name: "Português (Brasil)" }).click();

    await expect(page).toHaveURL(/\/pt-BR$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Transforme pesquisas dispersas em ideias claras",
      }),
    ).toBeVisible();

    await page.goto("/pt-BR/sign-in");
    await expect(
      page.getByText("Entrar no Next-Boilerplate", { exact: true }),
    ).toBeVisible();

    await page.getByRole("combobox", { name: "Idioma" }).click();
    await page.getByRole("option", { name: "English" }).click();

    await expect(page).toHaveURL(/\/en\/sign-in$/);
    await expect(
      page.getByText("Sign in to Next-Boilerplate", { exact: true }),
    ).toBeVisible();
  });

  test("redirects unauthenticated visitors away from /en/dashboard", async ({
    page,
  }) => {
    await page.goto("/en/dashboard");

    await expect(page).toHaveURL(
      /\/en\/sign-in\?callbackUrl=%2Fen%2Fdashboard/,
    );
    await expect(
      page.getByText("Sign in to Next-Boilerplate", { exact: true }),
    ).toBeVisible();
  });

  test("completes email sign-up, verification, dashboard access, sign-out, password reset, and responsive checks", async ({
    page,
  }) => {
    const userName = "Ada Lovelace";
    const email = `e2e-${randomUUID()}@example.com`;
    const initialPassword = "InitialPassword123!";
    const updatedPassword = "UpdatedPassword456!";
    createdEmails.push(email);

    // 1. Sign up and land on verify-email pending screen
    await page.goto("/en/sign-up");
    await page.getByLabel("Full name").fill(userName);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(initialPassword);
    await page
      .getByLabel("Confirm password", { exact: true })
      .fill(initialPassword);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(
      new RegExp(`/en/verify-email\\?email=${encodeURIComponent(email)}`),
    );
    await expect(page.getByText("Check your inbox")).toBeVisible();

    // 2. Unverified sign-in attempt shows EMAIL_NOT_VERIFIED alert + resend button
    await page.goto("/en/sign-in");
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(initialPassword);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(
      page.getByText("Verify your email before signing in"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Resend verification email" }),
    ).toBeVisible();

    // 3. Verify email via Better Auth verification token & enter dashboard
    const secret = resolveBetterAuthSecret();
    const verificationToken = await createEmailVerificationToken(secret, email);
    await page.goto(
      `/api/auth/verify-email?token=${encodeURIComponent(verificationToken)}&callbackURL=${encodeURIComponent("/en/verify-email?verified=1")}`,
    );

    await expect(page).toHaveURL(/\/en\/verify-email\?verified=1/);
    await expect(page.getByText("Email verified")).toBeVisible();

    await page.getByRole("button", { name: "Go to dashboard" }).click();
    await expect(page).toHaveURL(/\/en\/dashboard$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `Welcome back, ${userName}`,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("definition").filter({ hasText: email }),
    ).toBeVisible();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 4. Sign out and verify dashboard protection is active again
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/en\/sign-in$/);

    await page.goto("/en/dashboard");
    await expect(page).toHaveURL(
      /\/en\/sign-in\?callbackUrl=%2Fen%2Fdashboard/,
    );

    // 5. Forgot password -> DB token -> Reset password -> Sign in with new password
    await page.goto("/en/forgot-password");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();

    await expect(page.getByText("Check your email")).toBeVisible();

    const dbCtx = createE2eDb();
    let resetToken: string;
    try {
      const [createdUser] = await dbCtx.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, email));
      expect(createdUser).toBeTruthy();

      const [resetRow] = await dbCtx.db
        .select()
        .from(verification)
        .where(
          and(
            eq(verification.value, createdUser!.id),
            like(verification.identifier, "reset-password:%"),
          ),
        );
      expect(resetRow).toBeTruthy();
      resetToken = resetRow!.identifier.replace(/^reset-password:/, "");
    } finally {
      await dbCtx.cleanup();
    }

    await page.goto(
      `/api/auth/reset-password/${encodeURIComponent(resetToken)}?callbackURL=${encodeURIComponent("/en/reset-password")}`,
    );

    await expect(page).toHaveURL(/\/en\/reset-password\?token=/);
    await page
      .getByLabel("New password", { exact: true })
      .fill(updatedPassword);
    await page
      .getByLabel("Confirm new password", { exact: true })
      .fill(updatedPassword);
    await page.getByRole("button", { name: "Update password" }).click();

    await expect(page).toHaveURL(/\/en\/sign-in\?reset=success/);
    await expect(
      page.getByText(
        "Your password has been updated. Sign in with your new password.",
      ),
    ).toBeVisible();

    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(updatedPassword);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/en\/dashboard$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `Welcome back, ${userName}`,
      }),
    ).toBeVisible();
  });
});
