import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_APP_NAME,
  getAppConfig,
  toAppSlug,
  toDbName,
} from "./app-config";

describe("app-config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("exports Next-Boilerplate as DEFAULT_APP_NAME", () => {
    expect(DEFAULT_APP_NAME).toBe("Next-Boilerplate");
  });

  it("derives kebab-case slugs with toAppSlug and falls back when empty", () => {
    expect(toAppSlug("Next-Boilerplate")).toBe("next-boilerplate");
    expect(toAppSlug("My Cool App")).toBe("my-cool-app");
    expect(toAppSlug("  Café & Co.! ")).toBe("cafe-co");
    expect(toAppSlug("Next-Boilerplate")).toBe("next-boilerplate");
    expect(toAppSlug("   ")).toBe("next-boilerplate");
    expect(toAppSlug("!!!")).toBe("next-boilerplate");
  });

  it("derives snake_case database names with toDbName", () => {
    expect(toDbName("Next-Boilerplate")).toBe("next_boilerplate");
    expect(toDbName("My Cool App")).toBe("my_cool_app");
    expect(toDbName("   ")).toBe("next_boilerplate");
  });

  it("resolves default AppConfig when env vars are unset or blank", () => {
    expect(
      getAppConfig({
        NEXT_PUBLIC_APP_NAME: "   ",
        OTEL_SERVICE_NAME: "",
      }),
    ).toEqual({
      name: "Next-Boilerplate",
      slug: "next-boilerplate",
      dbName: "next_boilerplate",
      serviceName: "next-boilerplate",
      defaultFromEmail: "Next-Boilerplate <onboarding@resend.dev>",
      legalEmail: "legal@next-boilerplate.example",
      privacyEmail: "privacy@next-boilerplate.example",
    });
  });

  it("derives branding fields from NEXT_PUBLIC_APP_NAME and honors OTEL_SERVICE_NAME override", () => {
    expect(
      getAppConfig({
        NEXT_PUBLIC_APP_NAME: "  Acme Workspace  ",
      }),
    ).toEqual({
      name: "Acme Workspace",
      slug: "acme-workspace",
      dbName: "acme_workspace",
      serviceName: "acme-workspace",
      defaultFromEmail: "Acme Workspace <onboarding@resend.dev>",
      legalEmail: "legal@acme-workspace.example",
      privacyEmail: "privacy@acme-workspace.example",
    });

    expect(
      getAppConfig({
        NEXT_PUBLIC_APP_NAME: "Acme Workspace",
        OTEL_SERVICE_NAME: "custom-otel-svc",
      }).serviceName,
    ).toBe("custom-otel-svc");
  });

  it("reads process.env.NEXT_PUBLIC_APP_NAME when called without arguments", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_NAME", "Studio Pulse");
    vi.stubEnv("OTEL_SERVICE_NAME", "");

    const config = getAppConfig();
    expect(config.name).toBe("Studio Pulse");
    expect(config.slug).toBe("studio-pulse");
    expect(config.dbName).toBe("studio_pulse");
    expect(config.serviceName).toBe("studio-pulse");
  });
});
