import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createEmailVerificationToken } from "better-auth/api";
import { eq } from "drizzle-orm";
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

test.describe("Stripe billing, pricing & subscription management", () => {
  const createdEmails: string[] = [];

  test.afterAll(async () => {
    if (createdEmails.length === 0) {
      return;
    }

    const dbCtx = createE2eDb();
    try {
      for (const email of createdEmails) {
        await dbCtx.db
          .delete(verification)
          .where(eq(verification.identifier, email));
        await dbCtx.db.delete(user).where(eq(user.email, email));
      }
    } finally {
      await dbCtx.cleanup();
    }
  });

  test("renders localized Pricing section with Monthly/Annual toggle in en and pt-BR", async ({
    page,
  }) => {
    await page.goto("/en");
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: /Simple, transparent pricing/i,
      }),
    ).toBeVisible();
    await expect(page.getByText("$19")).toBeVisible();
    await page.getByRole("tab", { name: "Annual" }).click();
    await expect(page.getByText("$190")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/pt-BR");
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: /Preços simples e transparentes/i,
      }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Anual" }).click();
    await expect(page.getByText("$190")).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("redirects unauthenticated visitors away from /billing to sign-in", async ({
    page,
  }) => {
    await page.goto("/en/billing");
    await expect(page).toHaveURL(/\/en\/sign-in\?callbackUrl=%2Fen%2Fbilling/);

    await page.goto("/pt-BR/billing");
    await expect(page).toHaveURL(
      /\/pt-BR\/sign-in\?callbackUrl=%2Fpt-BR%2Fbilling/,
    );
  });

  test("renders Dashboard CurrentPlanCard and /billing page for authenticated user", async ({
    page,
  }) => {
    const email = `e2e-billing-${randomUUID()}@example.com`;
    const password = "BillingPassword123!";
    createdEmails.push(email);

    await page.goto("/en/sign-up");
    await page.getByLabel("Full name").fill("Billing User");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(
      new RegExp(`/en/verify-email\\?email=${encodeURIComponent(email)}`),
    );

    const secret = resolveBetterAuthSecret();
    const verificationToken = await createEmailVerificationToken(secret, email);
    await page.goto(
      `/api/auth/verify-email?token=${encodeURIComponent(verificationToken)}&callbackURL=${encodeURIComponent("/en/dashboard")}`,
    );

    await expect(page).toHaveURL(/\/en\/dashboard$/);
    await expect(page.getByText("Current plan")).toBeVisible();
    await page.getByRole("button", { name: "Manage plan" }).click();

    await expect(page).toHaveURL(/\/en\/billing$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Billing & Plans" }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
  });
});
