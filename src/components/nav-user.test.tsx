import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NavUser } from "@/components/nav-user";
import { SidebarProvider } from "@/components/ui/sidebar";
import { loadMessages } from "@/i18n/messages";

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

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

describe("NavUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders user name, email, initials fallback, and triggers Better Auth signOut from menu", async () => {
    mockSignOut.mockResolvedValueOnce({ data: { success: true } });

    render(
      <SidebarProvider>
        <NavUser
          user={{
            id: "usr_1",
            name: "Ada Lovelace",
            email: "ada@example.com",
            emailVerified: true,
            image: null,
          }}
        />
      </SidebarProvider>,
    );

    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
    expect(screen.getByText("ada@example.com")).toBeTruthy();
    expect(screen.getByText("AL")).toBeTruthy();

    const trigger = screen.getByRole("button");
    fireEvent.pointerDown(trigger);
    fireEvent.click(trigger);

    const signOutItem = await screen.findByText("Sign out");
    expect(screen.getByText("Verified")).toBeTruthy();
    expect(screen.getByText("Profile & session")).toBeTruthy();

    fireEvent.click(signOutItem);

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
    });
    expect(mockToastAdd).toHaveBeenCalledWith({
      type: "info",
      title: "You have been signed out.",
    });
    expect(mockPush).toHaveBeenCalledWith("/sign-in");
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
