import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChangePasswordForm } from "@/features/profile/components/change-password-form";
import { ProfileDetailsForm } from "@/features/profile/components/profile-details-form";
import { loadMessages } from "@/i18n/messages";

const enMessages = await loadMessages("en");

const mockRefresh = vi.fn();
const mockUpdateUser = vi.fn();
const mockChangePassword = vi.fn();
const mockToastAdd = vi.fn();
const mockUploadAvatarAction = vi.fn();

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
    if (typeof current === "object" && current !== null && segment in current) {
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
    refresh: mockRefresh,
  }),
}));

vi.mock("@/lib/auth/auth-client", () => ({
  authClient: {
    updateUser: (...args: unknown[]) => mockUpdateUser(...args),
    changePassword: (...args: unknown[]) => mockChangePassword(...args),
  },
}));

vi.mock("@/components/ui/toast", () => ({
  toast: {
    add: (...args: unknown[]) => mockToastAdd(...args),
  },
}));

vi.mock("@/features/profile/server/profile.actions", () => ({
  uploadAvatarAction: (...args: unknown[]) => mockUploadAvatarAction(...args),
}));

describe("Profile forms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateUser.mockResolvedValue({ data: { status: true } });
    mockChangePassword.mockResolvedValue({ data: { token: null } });
  });

  it("updates display name and avatar via Better Auth updateUser", async () => {
    render(
      <ProfileDetailsForm
        user={{
          id: "usr_1",
          name: "Ada Lovelace",
          email: "ada@example.com",
          emailVerified: true,
          image: null,
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Ada King" },
    });
    fireEvent.change(screen.getByLabelText("Avatar URL"), {
      target: { value: "https://example.com/ada.png" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalledWith({
        name: "Ada King",
        image: "https://example.com/ada.png",
      });
    });
    expect(mockToastAdd).toHaveBeenCalledWith({
      type: "success",
      title: "Profile updated successfully.",
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("changes password via Better Auth changePassword", async () => {
    render(<ChangePasswordForm />);

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "old-password-123" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "new-password-456" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "new-password-456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(mockChangePassword).toHaveBeenCalledWith({
        currentPassword: "old-password-123",
        newPassword: "new-password-456",
        revokeOtherSessions: true,
      });
    });
    expect(mockToastAdd).toHaveBeenCalledWith({
      type: "success",
      title: "Password updated successfully.",
    });
  });

  it("rejects unsupported avatar file types before calling uploadAvatarAction", async () => {
    render(
      <ProfileDetailsForm
        user={{
          id: "usr_1",
          name: "Ada Lovelace",
          email: "ada@example.com",
          emailVerified: true,
          image: null,
        }}
      />,
    );

    const fileInput = screen.getByLabelText("Upload avatar image");
    const badFile = new File(["<svg></svg>"], "avatar.svg", {
      type: "image/svg+xml",
    });

    fireEvent.change(fileInput, { target: { files: [badFile] } });

    expect(
      await screen.findByText(
        "Unsupported image format. Upload PNG, JPEG, or WebP.",
      ),
    ).toBeTruthy();
    expect(mockUploadAvatarAction).not.toHaveBeenCalled();
  });

  it("uploads valid avatar file and updates image field", async () => {
    mockUploadAvatarAction.mockResolvedValueOnce({
      ok: true,
      imageUrl: "/api/storage/avatar/usr_1/new-avatar.png",
    });

    render(
      <ProfileDetailsForm
        user={{
          id: "usr_1",
          name: "Ada Lovelace",
          email: "ada@example.com",
          emailVerified: true,
          image: null,
        }}
      />,
    );

    const fileInput = screen.getByLabelText("Upload avatar image");
    const pngFile = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
      "a.png",
      {
        type: "image/png",
      },
    );

    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      expect(mockUploadAvatarAction).toHaveBeenCalledTimes(1);
    });
    expect(
      (screen.getByLabelText("Avatar URL") as HTMLInputElement).value,
    ).toBe("/api/storage/avatar/usr_1/new-avatar.png");
    expect(mockToastAdd).toHaveBeenCalledWith({
      type: "success",
      title: "Avatar uploaded successfully.",
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
