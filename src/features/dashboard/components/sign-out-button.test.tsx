import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadMessages } from "@/i18n/messages";
import { SignOutButton } from "./sign-out-button";

const enMessages = await loadMessages("en");

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockSignOut = vi.fn();
const mockToastAdd = vi.fn();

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
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

vi.mock("@/lib/auth/auth-client", () => ({
  authClient: {
    signOut: (...args: unknown[]) => mockSignOut(...args),
  },
}));

vi.mock("@/components/ui/toast", () => ({
  toast: {
    add: (...args: unknown[]) => mockToastAdd(...args),
  },
}));

describe("SignOutButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("signs out via Better Auth, displays info toast, and navigates to /sign-in", async () => {
    mockSignOut.mockResolvedValueOnce({ data: { success: true }, error: null });

    render(<SignOutButton />);

    fireEvent.click(
      screen.getByRole("button", { name: enMessages.Dashboard.signOut }),
    );

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });

    expect(mockToastAdd).toHaveBeenCalledWith({
      type: "info",
      title: enMessages.Dashboard.signOutSuccess,
    });
    expect(mockPush).toHaveBeenCalledWith("/sign-in");
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("shows localized error toast when signOut returns an error", async () => {
    mockSignOut.mockResolvedValueOnce({
      data: null,
      error: { code: "UNKNOWN_ERROR", message: "Sign out failed" },
    });

    render(<SignOutButton />);

    fireEvent.click(
      screen.getByRole("button", { name: enMessages.Dashboard.signOut }),
    );

    await waitFor(() => {
      expect(mockToastAdd).toHaveBeenCalledWith({
        type: "error",
        title: enMessages.Auth.errors.GENERIC_ERROR,
      });
    });

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
