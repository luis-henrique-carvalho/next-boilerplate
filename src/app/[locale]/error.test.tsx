import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMessages } from "@/i18n/messages";
import AppGroupError from "./(app)/error";
import LocaleError from "./error";

const enMessages = await loadMessages("en");

function resolveTranslation(
  namespace: string | undefined,
  key: string,
): string {
  const segments = [
    ...(namespace ? namespace.split(".") : []),
    ...key.split("."),
  ];
  let current: unknown = enMessages;

  for (const segment of segments) {
    if (current && typeof current === "object" && segment in current) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return key;
    }
  }

  return typeof current === "string" ? current : key;
}

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    resolveTranslation(namespace, key),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("Localized error boundaries", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders localized runtime error fallback and invokes reset() on retry", () => {
    const reset = vi.fn();
    const error = Object.assign(new Error("Boom"), { digest: "err_123" });

    render(<LocaleError error={error} reset={reset} />);

    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText(/err_123/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Return home" }).getAttribute("href"),
    ).toBe("/");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("renders localized workspace error fallback in (app) group and invokes reset()", () => {
    const reset = vi.fn();
    const error = new Error("Workspace boom");

    render(<AppGroupError error={error} reset={reset} />);

    expect(screen.getByText("Unable to load this view")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Back to home" }).getAttribute("href"),
    ).toBe("/");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
