import { afterEach, describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

const ORIGINAL_APP_URL = process.env.NEXT_PUBLIC_APP_URL;

afterEach(() => {
  if (ORIGINAL_APP_URL === undefined) {
    delete process.env.NEXT_PUBLIC_APP_URL;
  } else {
    process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
  }
});

describe("SEO robots() and sitemap()", () => {
  it("allows public routes, disallows private routes, and sets sitemap URL", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://notebookai.example/";

    const result = robots();

    expect(result.sitemap).toBe("https://notebookai.example/sitemap.xml");
    expect(result.rules).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/en/dashboard",
        "/en/profile",
        "/en/billing",
        "/pt-BR/dashboard",
        "/pt-BR/profile",
        "/pt-BR/billing",
      ],
    });
  });

  it("emits localized public URLs with hreflang alternates in sitemap()", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://notebookai.example";

    const entries = sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toEqual([
      "https://notebookai.example/en",
      "https://notebookai.example/pt-BR",
      "https://notebookai.example/en/terms",
      "https://notebookai.example/pt-BR/terms",
      "https://notebookai.example/en/privacy",
      "https://notebookai.example/pt-BR/privacy",
    ]);

    expect(entries[0]?.alternates?.languages).toEqual({
      en: "https://notebookai.example/en",
      "pt-BR": "https://notebookai.example/pt-BR",
    });
    expect(entries[2]?.alternates?.languages).toEqual({
      en: "https://notebookai.example/en/terms",
      "pt-BR": "https://notebookai.example/pt-BR/terms",
    });
  });

  it("falls back to http://localhost:3000 when NEXT_PUBLIC_APP_URL is unset", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;

    expect(robots().sitemap).toBe("http://localhost:3000/sitemap.xml");
    expect(sitemap()[0]?.url).toBe("http://localhost:3000/en");
  });
});
