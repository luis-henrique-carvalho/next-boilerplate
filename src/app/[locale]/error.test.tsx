import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMessages } from "@/i18n/messages";

const mockReportClientError = vi.fn();

vi.mock("@/lib/observability/client-reporter", () => ({
  reportClientError: (...args: unknown[]) => mockReportClientError(...args),
}));

import GlobalError from "../global-error";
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
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders localized runtime error fallback, reports with runtime scope, and invokes reset() on retry", () => {
    const reset = vi.fn();
    const error = Object.assign(new Error("Boom"), { digest: "err_123" });

    render(<LocaleError error={error} reset={reset} />);

    expect(mockReportClientError).toHaveBeenCalledWith(error, {
      scope: "runtime",
      digest: "err_123",
    });
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText(/err_123/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Return home" }).getAttribute("href"),
    ).toBe("/");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("renders localized workspace error fallback in (app) group, reports with app scope, and invokes reset()", () => {
    const reset = vi.fn();
    const error = new Error("Workspace boom");

    render(<AppGroupError error={error} reset={reset} />);

    expect(mockReportClientError).toHaveBeenCalledWith(error, {
      scope: "app",
      digest: undefined,
    });
    expect(screen.getByText("Unable to load this view")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Back to home" }).getAttribute("href"),
    ).toBe("/");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("renders GlobalError fallback, reports with global scope and digest, and invokes reset()", () => {
    const reset = vi.fn();
    const error = Object.assign(new Error("Root layout boom"), {
      digest: "global_456",
    });

    render(<GlobalError error={error} reset={reset} />, {
      container: document.documentElement,
    });

    expect(mockReportClientError).toHaveBeenCalledWith(error, {
      scope: "global",
      digest: "global_456",
    });
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText(/global_456/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
