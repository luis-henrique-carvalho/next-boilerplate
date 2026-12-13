import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { logger } from "@/lib/observability/logger.server";
import { resend } from "./resend";
import {
  getEmailSender,
  isLiveEmailEnabled,
  renderEmailLayout,
} from "./transport.server";
import { buildWelcomeEmail, sendWelcomeEmail } from "./welcome.server";

describe("transactional email helpers & welcome template", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("uses RESEND_FROM_EMAIL when configured and falls back to default sender", () => {
    vi.stubEnv("RESEND_FROM_EMAIL", "");
    expect(getEmailSender()).toBe("Next-Boilerplate <onboarding@resend.dev>");

    vi.stubEnv("RESEND_FROM_EMAIL", "Team <team@next-boilerplate.test>");
    expect(getEmailSender()).toBe("Team <team@next-boilerplate.test>");
  });

  it("detects live Resend keys and rejects placeholder values", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(isLiveEmailEnabled()).toBe(false);

    vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");
    expect(isLiveEmailEnabled()).toBe(false);

    vi.stubEnv("RESEND_API_KEY", "re_placeholder");
    expect(isLiveEmailEnabled()).toBe(false);

    vi.stubEnv("RESEND_API_KEY", "re_live_123456");
    expect(isLiveEmailEnabled()).toBe(true);
  });

  it("builds localized en and pt-BR welcome emails and escapes HTML in recipient name", () => {
    const enEmail = buildWelcomeEmail({
      name: "Ada <Admin>",
      locale: "en",
      dashboardUrl: "http://localhost:3000/en/dashboard",
    });

    expect(enEmail.subject).toMatch(/welcome to next-boilerplate/i);
    expect(enEmail.html).toContain("Ada &lt;Admin&gt;");
    expect(enEmail.html).toContain("http://localhost:3000/en/dashboard");
    expect(enEmail.text).toContain("http://localhost:3000/en/dashboard");

    const ptEmail = buildWelcomeEmail({
      name: "   ",
      locale: "pt-BR",
      dashboardUrl: "http://localhost:3000/pt-BR/dashboard",
    });

    expect(ptEmail.subject).toMatch(/boas-vindas ao next-boilerplate/i);
    expect(ptEmail.html).toContain("http://localhost:3000/pt-BR/dashboard");
    expect(ptEmail.text).toContain("http://localhost:3000/pt-BR/dashboard");
  });

  it("rejects non-http(s) ctaUrl values in renderEmailLayout", () => {
    expect(() =>
      renderEmailLayout({
        heading: "Hello",
        greeting: "Hi",
        body: "Body",
        ctaLabel: "Open",
        ctaUrl: "javascript:alert(1)",
        footer: "Footer",
      }),
    ).toThrow(/protocol/i);

    expect(() =>
      renderEmailLayout({
        heading: "Hello",
        greeting: "Hi",
        body: "Body",
        ctaLabel: "Open",
        ctaUrl: "not-a-url",
        footer: "Footer",
      }),
    ).toThrow(/Invalid transactional email CTA URL/);
  });

  it("logs safely via structured logger when RESEND_API_KEY is placeholder in non-production", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");
    const infoSpy = vi.spyOn(logger, "info");
    const sendSpy = vi.spyOn(resend.emails, "send");

    const result = await sendWelcomeEmail({
      to: "ada@example.com",
      name: "Ada Lovelace",
      locale: "pt-BR",
    });

    expect(result).toEqual({ delivered: false, mode: "console" });
    expect(sendSpy).not.toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "transactional-email",
        tag: "welcome",
        to: "ada@example.com",
        locale: "pt-BR",
      }),
      expect.any(String),
    );
  });

  it("throws when RESEND_API_KEY is missing in production and masks email logs on live send", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESEND_API_KEY", "re_your_api_key_here");

    await expect(
      sendWelcomeEmail({
        to: "ada@example.com",
        name: "Ada Lovelace",
        locale: "en",
      }),
    ).rejects.toThrow(/RESEND_API_KEY/);

    vi.stubEnv("RESEND_API_KEY", "re_live_test_key");
    const infoSpy = vi.spyOn(logger, "info");
    vi.spyOn(resend.emails, "send").mockResolvedValueOnce({
      data: { id: "email_prod_1" },
      error: null,
      headers: null,
    });

    const result = await sendWelcomeEmail({
      to: "ada@example.com",
      name: "Ada Lovelace",
      locale: "en",
    });

    expect(result).toEqual({
      delivered: true,
      mode: "resend",
      id: "email_prod_1",
    });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "transactional-email",
        tag: "welcome",
        to: "ad***@example.com",
        locale: "en",
        emailId: "email_prod_1",
      }),
      expect.any(String),
    );
  });

  it("sends via Resend using RESEND_FROM_EMAIL when live key is configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_live_test_key");
    vi.stubEnv(
      "RESEND_FROM_EMAIL",
      "Next-Boilerplate <hello@next-boilerplate.test>",
    );
    const sendSpy = vi.spyOn(resend.emails, "send").mockResolvedValueOnce({
      data: { id: "email_welcome_1" },
      error: null,
      headers: null,
    });

    const result = await sendWelcomeEmail({
      to: "ada@example.com",
      name: "Ada Lovelace",
      locale: "en",
    });

    expect(result).toEqual({
      delivered: true,
      mode: "resend",
      id: "email_welcome_1",
    });
    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Next-Boilerplate <hello@next-boilerplate.test>",
        to: "ada@example.com",
        subject: expect.stringMatching(/welcome/i),
        html: expect.stringContaining("Ada Lovelace"),
        text: expect.stringContaining("Ada Lovelace"),
      }),
    );
  });
});
