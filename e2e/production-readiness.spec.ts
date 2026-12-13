import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers/e2e-harness";

const LEGAL_PAGES = [
  { path: "/en/terms", title: "Terms of Service" },
  { path: "/pt-BR/terms", title: "Termos de Uso" },
  { path: "/en/privacy", title: "Privacy Policy" },
  { path: "/pt-BR/privacy", title: "Política de Privacidade" },
] as const;

test.describe("Production readiness: legal pages and SEO endpoints", () => {
  for (const entry of LEGAL_PAGES) {
    test(`renders ${entry.path} with HTTP 200 and zero horizontal overflow on desktop & mobile`, async ({
      page,
    }) => {
      const response = await page.goto(entry.path);
      expect(response?.status()).toBe(200);

      await expect(
        page.getByRole("heading", { level: 1, name: entry.title }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.setViewportSize({ width: 390, height: 844 });
      await assertNoHorizontalOverflow(page);
    });
  }

  test("links Terms and Privacy from Landing footer and Auth shell", async ({
    page,
  }) => {
    await page.goto("/en");
    const footer = page.locator("footer");
    await expect(
      footer.getByRole("link", { name: "Terms of Service" }),
    ).toHaveAttribute("href", "/en/terms");
    await expect(
      footer.getByRole("link", { name: "Privacy Policy" }),
    ).toHaveAttribute("href", "/en/privacy");

    await page.goto("/en/sign-in");
    const authFooter = page.locator("footer");
    await expect(
      authFooter.getByRole("link", { name: "Terms of Service" }),
    ).toHaveAttribute("href", "/en/terms");
    await expect(
      authFooter.getByRole("link", { name: "Privacy Policy" }),
    ).toHaveAttribute("href", "/en/privacy");
  });

  test("serves /robots.txt and /sitemap.xml with HTTP 200 and expected directives", async ({
    request,
  }) => {
    const robotsResponse = await request.get("/robots.txt");
    expect(robotsResponse.status()).toBe(200);
    const robotsText = await robotsResponse.text();
    expect(robotsText).toContain("Disallow: /api/");
    expect(robotsText).toContain("Disallow: /en/dashboard");
    expect(robotsText).toContain("Disallow: /pt-BR/dashboard");
    expect(robotsText).toContain("Disallow: /en/billing");
    expect(robotsText).toContain("Sitemap:");

    const sitemapResponse = await request.get("/sitemap.xml");
    expect(sitemapResponse.status()).toBe(200);
    const sitemapText = await sitemapResponse.text();
    expect(sitemapText).toContain("/en/terms");
    expect(sitemapText).toContain("/pt-BR/terms");
    expect(sitemapText).toContain("/en/privacy");
    expect(sitemapText).toContain("/pt-BR/privacy");
  });
});
