import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MESSAGE_NAMESPACES, loadMessages } from "@/i18n/messages";
import { isAppLocale, resolveAppLocale, routing } from "@/i18n/routing";

function collectLeafKeys(
  record: Record<string, unknown>,
  prefix = "",
): Map<string, string> {
  const entries = new Map<string, string>();

  for (const [key, value] of Object.entries(record)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [nestedKey, nestedValue] of collectLeafKeys(
        value as Record<string, unknown>,
        fullKey,
      )) {
        entries.set(nestedKey, nestedValue);
      }
    } else {
      entries.set(fullKey, String(value));
    }
  }

  return entries;
}

function extractPlaceholders(message: string): string[] {
  return [...message.matchAll(/\{([a-zA-Z0-9_]+)\}/g)]
    .map((match) => match[1])
    .sort();
}

describe("i18n routing and message catalogs", () => {
  it("configures en as default and supports en and pt-BR with always prefix", () => {
    expect(routing.locales).toEqual(["en", "pt-BR"]);
    expect(routing.defaultLocale).toBe("en");
    expect(routing.localePrefix).toBe("always");
  });

  it("narrows valid locales with isAppLocale", () => {
    expect(isAppLocale("en")).toBe(true);
    expect(isAppLocale("pt-BR")).toBe(true);
    expect(isAppLocale("pt")).toBe(false);
    expect(isAppLocale("es")).toBe(false);
    expect(isAppLocale("")).toBe(false);
  });

  it("resolves supported locales and falls back to defaultLocale in resolveAppLocale", () => {
    expect(resolveAppLocale("en")).toBe("en");
    expect(resolveAppLocale("pt-BR")).toBe("pt-BR");
    expect(resolveAppLocale("pt")).toBe("en");
    expect(resolveAppLocale("fr")).toBe("en");
    expect(resolveAppLocale("")).toBe("en");
  });

  it("keeps one catalog file per registered namespace in every locale folder", () => {
    const expected = Object.values(MESSAGE_NAMESPACES)
      .map((file) => `${file}.json`)
      .sort();

    for (const locale of routing.locales) {
      const dir = path.resolve(process.cwd(), "messages", locale);
      expect(fs.readdirSync(dir).sort()).toEqual(expected);
    }
  });

  it("maintains identical keys and placeholders between en and pt-BR catalogs", async () => {
    const [enMessages, ptBrMessages] = await Promise.all([
      loadMessages("en"),
      loadMessages("pt-BR"),
    ]);

    expect(Object.keys(enMessages).sort()).toEqual([
      "Auth",
      "Billing",
      "Common",
      "Dashboard",
      "Errors",
      "Landing",
      "Legal",
      "Profile",
    ]);
    expect(Object.keys(ptBrMessages).sort()).toEqual([
      "Auth",
      "Billing",
      "Common",
      "Dashboard",
      "Errors",
      "Landing",
      "Legal",
      "Profile",
    ]);

    const enLeaves = collectLeafKeys({ ...enMessages });
    const ptLeaves = collectLeafKeys({ ...ptBrMessages });

    expect([...enLeaves.keys()].sort()).toEqual([...ptLeaves.keys()].sort());

    for (const [key, enValue] of enLeaves.entries()) {
      const ptValue = ptLeaves.get(key);
      expect(ptValue).toBeTruthy();
      expect(extractPlaceholders(ptValue ?? "")).toEqual(
        extractPlaceholders(enValue),
      );
    }
  });
});
