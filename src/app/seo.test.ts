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
    process.env.NEXT_PUBLIC_APP_URL = "https://next-boilerplate.example/";

    const result = robots();

    expect(result.sitemap).toBe("https://next-boilerplate.example/sitemap.xml");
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
    process.env.NEXT_PUBLIC_APP_URL = "https://next-boilerplate.example";

    const entries = sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toEqual([
      "https://next-boilerplate.example/en",
      "https://next-boilerplate.example/pt-BR",
      "https://next-boilerplate.example/en/terms",
      "https://next-boilerplate.example/pt-BR/terms",
      "https://next-boilerplate.example/en/privacy",
      "https://next-boilerplate.example/pt-BR/privacy",
    ]);

    expect(entries[0]?.alternates?.languages).toEqual({
      en: "https://next-boilerplate.example/en",
      "pt-BR": "https://next-boilerplate.example/pt-BR",
    });
    expect(entries[2]?.alternates?.languages).toEqual({
      en: "https://next-boilerplate.example/en/terms",
      "pt-BR": "https://next-boilerplate.example/pt-BR/terms",
    });
  });

  it("falls back to http://localhost:3000 when NEXT_PUBLIC_APP_URL is unset", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;

    expect(robots().sitemap).toBe("http://localhost:3000/sitemap.xml");
    expect(sitemap()[0]?.url).toBe("http://localhost:3000/en");
  });
});
