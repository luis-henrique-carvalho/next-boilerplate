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

test.describe("Dashboard Portuguese localization & layout", () => {
  test.use({ locale: "pt-BR" });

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

  test("renders /pt-BR/dashboard in Portuguese with zero untranslated widget strings and zero horizontal overflow", async ({
    page,
  }) => {
    const email = `e2e-pt-dash-${randomUUID()}@example.com`;
    const password = "PortugueseDashboard123!";
    createdEmails.push(email);

    await page.goto("/pt-BR/sign-up");
    await page.getByLabel("Nome completo").fill("Ada Lovelace");
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByLabel("Confirmar senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Criar conta" }).click();

    await expect(page).toHaveURL(/\/pt-BR\/verify-email/);

    const secret = resolveBetterAuthSecret();
    const token = await createEmailVerificationToken(secret, email);
    await page.goto(
      `/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent("/pt-BR/dashboard")}`,
    );

    await expect(page).toHaveURL(/\/pt-BR\/dashboard$/);

    await expect(page.getByText("Receita total")).toBeVisible();
    await expect(page.getByText("Novos clientes")).toBeVisible();
    await expect(page.getByText("Contas ativas")).toBeVisible();
    await expect(page.getByText("Taxa de crescimento")).toBeVisible();
    await expect(page.getByText("Total de visitantes")).toBeVisible();
    await expect(page.getByText("Total dos últimos 3 meses")).toBeVisible();
    await expect(page.getByText("Colunas")).toBeVisible();
    await expect(page.getByText("Adicionar seção")).toBeVisible();
    await expect(page.getByText("Tipo de seção")).toBeVisible();
    await expect(page.getByText(/Página 1 de \d+/)).toBeVisible();

    await expect(page.getByText("Total Revenue")).toHaveCount(0);
    await expect(page.getByText("Visitors for the last 6 months")).toHaveCount(
      0,
    );
    await expect(page.getByText("Total Visitors")).toHaveCount(0);
    await expect(page.getByText("Section Type")).toHaveCount(0);
    await expect(page.getByText("Rows per page")).toHaveCount(0);

    await page.setViewportSize({ width: 1440, height: 900 });
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
  });
});
