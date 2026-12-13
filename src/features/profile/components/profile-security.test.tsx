import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveSessionsCard } from "@/features/profile/components/active-sessions-card";
import { ConnectedAccountsCard } from "@/features/profile/components/connected-accounts-card";
import { DeleteAccountCard } from "@/features/profile/components/delete-account-card";
import { loadMessages } from "@/i18n/messages";

const enMessages = await loadMessages("en");

const mockRefresh = vi.fn();
const mockReplace = vi.fn();
const mockRevokeSession = vi.fn();
const mockRevokeOtherSessions = vi.fn();
const mockLinkSocial = vi.fn();
const mockUnlinkAccount = vi.fn();
const mockDeleteUser = vi.fn();
const mockToastAdd = vi.fn();

function resolveTranslation(
  namespace: string | undefined,
  key: string,
  values?: Record<string, string | number>,
): string {
  const segments = [
    ...(namespace ? namespace.split(".") : []),
    ...key.split("."),
  ];
  let current: unknown = enMessages;

  for (const segment of segments) {
    if (typeof current === "object" && current !== null && segment in current) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return key;
    }
  }

  if (typeof current !== "string") {
    return key;
  }

  if (!values) {
    return current;
  }

  return Object.entries(values).reduce(
    (acc, [paramKey, paramValue]) =>
      acc.replace(`{${paramKey}}`, String(paramValue)),
    current,
  );
}

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations:
    (namespace?: string) =>
    (key: string, values?: Record<string, string | number>) =>
      resolveTranslation(namespace, key, values),
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
    replace: mockReplace,
  }),
}));

vi.mock("@/lib/auth/auth-client", () => ({
  authClient: {
    revokeSession: (...args: unknown[]) => mockRevokeSession(...args),
    revokeOtherSessions: (...args: unknown[]) =>
      mockRevokeOtherSessions(...args),
    linkSocial: (...args: unknown[]) => mockLinkSocial(...args),
    unlinkAccount: (...args: unknown[]) => mockUnlinkAccount(...args),
    deleteUser: (...args: unknown[]) => mockDeleteUser(...args),
  },
}));

vi.mock("@/components/ui/toast", () => ({
  toast: {
    add: (...args: unknown[]) => mockToastAdd(...args),
  },
}));

describe("Profile security components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRevokeSession.mockResolvedValue({ data: { status: true } });
    mockRevokeOtherSessions.mockResolvedValue({ data: { status: true } });
    mockLinkSocial.mockResolvedValue({
      data: { url: "https://accounts.google.com" },
    });
    mockUnlinkAccount.mockResolvedValue({ data: { status: true } });
    mockDeleteUser.mockResolvedValue({ data: { success: true } });
  });

  describe("ActiveSessionsCard", () => {
    it("renders current and other sessions and revokes individual or all other sessions", async () => {
      render(
        <ActiveSessionsCard
          initialSessions={[
            {
              id: "ses_current",
              token: "tok_current",
              ipAddress: "127.0.0.1",
              userAgent:
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0.0.0 Safari/537.36",
              createdAt: "2026-12-01T10:00:00.000Z",
              expiresAt: "2026-12-10T10:00:00.000Z",
              isCurrent: true,
            },
            {
              id: "ses_other",
              token: "tok_other",
              ipAddress: "10.0.0.2",
              userAgent:
                "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Firefox/128.0",
              createdAt: "2026-12-01T09:00:00.000Z",
              expiresAt: "2026-12-10T09:00:00.000Z",
              isCurrent: false,
            },
          ]}
        />,
      );

      expect(screen.getByText("Current session")).toBeTruthy();
      expect(screen.getByText("Other device")).toBeTruthy();
      expect(screen.getByText("Chrome · macOS")).toBeTruthy();
      expect(screen.getByText("Firefox · Linux")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Revoke" }));

      await waitFor(() => {
        expect(mockRevokeSession).toHaveBeenCalledWith({ token: "tok_other" });
      });
      expect(mockToastAdd).toHaveBeenCalledWith({
        type: "success",
        title: "Session revoked.",
      });
      expect(screen.queryByText("Firefox · Linux")).toBeNull();
    });

    it("revokes all other sessions via revokeOtherSessions", async () => {
      render(
        <ActiveSessionsCard
          initialSessions={[
            {
              id: "ses_current",
              token: "tok_current",
              ipAddress: "127.0.0.1",
              userAgent: "curl/8.0",
              createdAt: "2026-12-01T10:00:00.000Z",
              expiresAt: "2026-12-10T10:00:00.000Z",
              isCurrent: true,
            },
            {
              id: "ses_other_1",
              token: "tok_other_1",
              ipAddress: "10.0.0.2",
              userAgent: null,
              createdAt: "2026-12-01T09:00:00.000Z",
              expiresAt: "2026-12-10T09:00:00.000Z",
              isCurrent: false,
            },
          ]}
        />,
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Revoke all other sessions" }),
      );

      await waitFor(() => {
        expect(mockRevokeOtherSessions).toHaveBeenCalledTimes(1);
      });
      expect(mockToastAdd).toHaveBeenCalledWith({
        type: "success",
        title: "All other sessions have been revoked.",
      });
      expect(screen.queryByText("Unknown device")).toBeNull();
    });
  });

  describe("ConnectedAccountsCard", () => {
    it("blocks unlinking when Google is the sole sign-in method", () => {
      render(
        <ConnectedAccountsCard
          googleOAuthEnabled={true}
          initialAccounts={[
            {
              id: "acc_google",
              providerId: "google",
              accountId: "g_123",
              createdAt: "2026-12-01T10:00:00.000Z",
              scopes: [],
            },
          ]}
        />,
      );

      expect(screen.getByText("Single sign-in method")).toBeTruthy();
      expect(
        (screen.getByRole("button", { name: "Unlink" }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    it("allows unlinking Google when a credential fallback exists and linking when disconnected", async () => {
      render(
        <ConnectedAccountsCard
          googleOAuthEnabled={true}
          initialAccounts={[
            {
              id: "acc_cred",
              providerId: "credential",
              accountId: "usr_1",
              createdAt: "2026-12-01T10:00:00.000Z",
              scopes: [],
            },
            {
              id: "acc_google",
              providerId: "google",
              accountId: "g_123",
              createdAt: "2026-12-01T10:00:00.000Z",
              scopes: [],
            },
          ]}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "Unlink" }));

      await waitFor(() => {
        expect(mockUnlinkAccount).toHaveBeenCalledWith({
          accountId: "g_123",
        });
      });

      const linkButton = await screen.findByRole("button", {
        name: "Link Google",
      });
      fireEvent.click(linkButton);

      await waitFor(() => {
        expect(mockLinkSocial).toHaveBeenCalledWith({
          provider: "google",
          callbackURL: "/en/profile",
        });
      });
    });
  });

  describe("DeleteAccountCard", () => {
    it("requires password confirmation before calling deleteUser and redirects to sign-in", async () => {
      render(<DeleteAccountCard hasCredentialAccount={true} />);

      fireEvent.click(screen.getByRole("button", { name: "Delete account" }));

      const confirmButton = await screen.findByRole("button", {
        name: "Delete my account",
      });
      fireEvent.click(confirmButton);

      expect(
        screen.getByText("Enter your password to confirm account deletion."),
      ).toBeTruthy();
      expect(mockDeleteUser).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText("Confirm with your password"), {
        target: { value: "MySecret123!" },
      });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(mockDeleteUser).toHaveBeenCalledWith({
          password: "MySecret123!",
        });
      });
      expect(mockReplace).toHaveBeenCalledWith("/sign-in");
      expect(mockRefresh).toHaveBeenCalled();
    });

    it("requires DELETE keyword when user has no credential account", async () => {
      render(<DeleteAccountCard hasCredentialAccount={false} />);

      fireEvent.click(screen.getByRole("button", { name: "Delete account" }));

      const confirmButton = await screen.findByRole("button", {
        name: "Delete my account",
      });
      fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), {
        target: { value: "wrong" },
      });
      fireEvent.click(confirmButton);

      expect(
        screen.getByText("Type DELETE to confirm account deletion."),
      ).toBeTruthy();
      expect(mockDeleteUser).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), {
        target: { value: "DELETE" },
      });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(mockDeleteUser).toHaveBeenCalledWith({});
      });
    });
  });
});
