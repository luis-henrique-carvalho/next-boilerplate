import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadMessages } from "@/i18n/messages";
import { ForgotPasswordForm } from "./forgot-password-form";
import { ResetPasswordForm } from "./reset-password-form";
import { SignInForm } from "./sign-in-form";
import { SignUpForm } from "./sign-up-form";
import { VerifyEmailCard } from "./verify-email-card";

const enMessages = await loadMessages("en");

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockSignInEmail = vi.fn();
const mockSignInSocial = vi.fn();
const mockSignUpEmail = vi.fn();
const mockRequestPasswordReset = vi.fn();
const mockResetPassword = vi.fn();
const mockSendVerificationEmail = vi.fn();
const mockVerifyEmail = vi.fn();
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
    if (current && typeof current === "object" && segment in current) {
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
    (acc, [param, val]) => acc.replaceAll(`{${param}}`, String(val)),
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
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

vi.mock("@/lib/auth/auth-client", () => ({
  authClient: {
    signIn: {
      email: (...args: unknown[]) => mockSignInEmail(...args),
      social: (...args: unknown[]) => mockSignInSocial(...args),
    },
    signUp: {
      email: (...args: unknown[]) => mockSignUpEmail(...args),
    },
    requestPasswordReset: (...args: unknown[]) =>
      mockRequestPasswordReset(...args),
    resetPassword: (...args: unknown[]) => mockResetPassword(...args),
    sendVerificationEmail: (...args: unknown[]) =>
      mockSendVerificationEmail(...args),
    verifyEmail: (...args: unknown[]) => mockVerifyEmail(...args),
  },
}));

vi.mock("@/components/ui/toast", () => ({
  toast: {
    add: (...args: unknown[]) => mockToastAdd(...args),
  },
}));

describe("Auth UI forms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("SignInForm", () => {
    it("renders localized FieldError messages on invalid submission", async () => {
      render(<SignInForm />);

      fireEvent.click(
        screen.getByRole("button", { name: enMessages.Auth.signIn.submit }),
      );

      expect(
        await screen.findByText(enMessages.Auth.validation.emailRequired),
      ).toBeTruthy();
      expect(
        await screen.findByText(enMessages.Auth.validation.passwordRequired),
      ).toBeTruthy();
      expect(mockSignInEmail).not.toHaveBeenCalled();
    });

    it("triggers native Google OAuth sign-in", async () => {
      mockSignInSocial.mockResolvedValueOnce({ data: {}, error: null });

      render(<SignInForm callbackUrl="/pt-BR/dashboard" />);

      fireEvent.click(
        screen.getByRole("button", {
          name: enMessages.Auth.signIn.googleButton,
        }),
      );

      await waitFor(() => {
        expect(mockSignInSocial).toHaveBeenCalledWith({
          provider: "google",
          callbackURL: "/en/dashboard",
        });
      });
    });

    it("handles EMAIL_NOT_VERIFIED and resends verification email", async () => {
      mockSignInEmail.mockResolvedValueOnce({
        data: null,
        error: { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" },
      });
      mockSendVerificationEmail.mockResolvedValueOnce({
        data: { status: true },
        error: null,
      });

      render(<SignInForm />);

      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signIn.emailLabel),
        { target: { value: "ada@example.com" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signIn.passwordLabel),
        { target: { value: "password123" } },
      );
      fireEvent.click(
        screen.getByRole("button", { name: enMessages.Auth.signIn.submit }),
      );

      expect(
        await screen.findByText(enMessages.Auth.signIn.unverifiedTitle),
      ).toBeTruthy();

      fireEvent.click(
        screen.getByRole("button", {
          name: enMessages.Auth.signIn.resendButton,
        }),
      );

      await waitFor(() => {
        expect(mockSendVerificationEmail).toHaveBeenCalledWith({
          email: "ada@example.com",
          callbackURL: "/en/verify-email?verified=1",
        });
      });

      expect(
        await screen.findByText(enMessages.Auth.signIn.resendSuccess),
      ).toBeTruthy();
      expect(mockToastAdd).toHaveBeenCalledWith({
        type: "success",
        title: enMessages.Auth.signIn.resendSuccess,
      });
    });

    it("shows password reset banner and redirects after successful sign-in", async () => {
      mockSignInEmail.mockResolvedValueOnce({ data: {}, error: null });

      render(<SignInForm resetSuccess />);

      expect(
        screen.getByText(enMessages.Auth.signIn.resetSuccessBanner),
      ).toBeTruthy();

      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signIn.emailLabel),
        { target: { value: "ada@example.com" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signIn.passwordLabel),
        { target: { value: "password123" } },
      );
      fireEvent.click(
        screen.getByRole("button", { name: enMessages.Auth.signIn.submit }),
      );

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith("/dashboard");
        expect(mockRefresh).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("SignUpForm", () => {
    it("shows FieldError when passwords do not match", async () => {
      render(<SignUpForm />);

      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.nameLabel),
        { target: { value: "Ada Lovelace" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.emailLabel),
        { target: { value: "ada@example.com" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.passwordLabel),
        { target: { value: "password123" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.confirmPasswordLabel),
        { target: { value: "different123" } },
      );
      fireEvent.click(
        screen.getByRole("button", { name: enMessages.Auth.signUp.submit }),
      );

      expect(
        await screen.findByText(enMessages.Auth.validation.passwordsMismatch),
      ).toBeTruthy();
      expect(mockSignUpEmail).not.toHaveBeenCalled();
    });

    it("submits signUp.email and redirects to verify-email", async () => {
      mockSignUpEmail.mockResolvedValueOnce({ data: {}, error: null });

      render(<SignUpForm />);

      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.nameLabel),
        { target: { value: "Ada Lovelace" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.emailLabel),
        { target: { value: "ada@example.com" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.passwordLabel),
        { target: { value: "password123" } },
      );
      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.signUp.confirmPasswordLabel),
        { target: { value: "password123" } },
      );
      fireEvent.click(
        screen.getByRole("button", { name: enMessages.Auth.signUp.submit }),
      );

      await waitFor(() => {
        expect(mockSignUpEmail).toHaveBeenCalledWith({
          name: "Ada Lovelace",
          email: "ada@example.com",
          password: "password123",
          callbackURL: "/en/verify-email?verified=1",
        });
      });

      expect(mockPush).toHaveBeenCalledWith(
        "/verify-email?email=ada%40example.com",
      );
    });
  });

  describe("ForgotPasswordForm", () => {
    it("calls requestPasswordReset and shows confirmation alert", async () => {
      mockRequestPasswordReset.mockResolvedValueOnce({
        data: { status: true },
        error: null,
      });

      render(<ForgotPasswordForm />);

      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.forgotPassword.emailLabel),
        { target: { value: "grace@example.com" } },
      );
      fireEvent.click(
        screen.getByRole("button", {
          name: enMessages.Auth.forgotPassword.submit,
        }),
      );

      await waitFor(() => {
        expect(mockRequestPasswordReset).toHaveBeenCalledWith({
          email: "grace@example.com",
          redirectTo: "/en/reset-password",
        });
      });

      expect(
        await screen.findByText(enMessages.Auth.forgotPassword.sentTitle),
      ).toBeTruthy();
      expect(
        screen.getByText(
          "If an account exists for grace@example.com, we sent a password reset link.",
        ),
      ).toBeTruthy();
    });
  });

  describe("ResetPasswordForm", () => {
    it("renders invalid token alert when token is missing or errorCode is provided", () => {
      render(<ResetPasswordForm errorCode="TOKEN_EXPIRED" />);

      expect(
        screen.getByText(enMessages.Auth.resetPassword.invalidTokenTitle),
      ).toBeTruthy();
      expect(
        screen.getByText(enMessages.Auth.errors.TOKEN_EXPIRED),
      ).toBeTruthy();
      const requestNewLink = screen.getByRole("button", {
        name: enMessages.Auth.resetPassword.requestNewLink,
      });
      expect(requestNewLink.getAttribute("href")).toBe("/forgot-password");
    });

    it("submits resetPassword with valid token and navigates to sign-in", async () => {
      mockResetPassword.mockResolvedValueOnce({
        data: { status: true },
        error: null,
      });

      render(<ResetPasswordForm token="reset-token-123" />);

      fireEvent.change(
        screen.getByLabelText(enMessages.Auth.resetPassword.passwordLabel),
        { target: { value: "new-password-123" } },
      );
      fireEvent.change(
        screen.getByLabelText(
          enMessages.Auth.resetPassword.confirmPasswordLabel,
        ),
        { target: { value: "new-password-123" } },
      );
      fireEvent.click(
        screen.getByRole("button", {
          name: enMessages.Auth.resetPassword.submit,
        }),
      );

      await waitFor(() => {
        expect(mockResetPassword).toHaveBeenCalledWith({
          newPassword: "new-password-123",
          token: "reset-token-123",
        });
      });

      expect(mockToastAdd).toHaveBeenCalledWith({
        type: "success",
        title: enMessages.Auth.resetPassword.successTitle,
        description: enMessages.Auth.resetPassword.successDescription,
      });
      expect(mockPush).toHaveBeenCalledWith("/sign-in?reset=success");
    });
  });

  describe("VerifyEmailCard", () => {
    it("renders resend form prefilled with email and submits sendVerificationEmail", async () => {
      mockSendVerificationEmail.mockResolvedValueOnce({
        data: { status: true },
        error: null,
      });

      render(<VerifyEmailCard email="ada@example.com" />);

      const emailInput = screen.getByLabelText(
        enMessages.Auth.verifyEmail.resendLabel,
      ) as HTMLInputElement;
      expect(emailInput.value).toBe("ada@example.com");

      fireEvent.click(
        screen.getByRole("button", {
          name: enMessages.Auth.verifyEmail.resendButton,
        }),
      );

      await waitFor(() => {
        expect(mockSendVerificationEmail).toHaveBeenCalledWith({
          email: "ada@example.com",
          callbackURL: "/en/verify-email?verified=1",
        });
      });

      expect(
        await screen.findByText(enMessages.Auth.verifyEmail.resendSuccess),
      ).toBeTruthy();
    });

    it("renders verified state with dashboard CTA", () => {
      render(<VerifyEmailCard verified />);

      expect(
        screen.getByText(enMessages.Auth.verifyEmail.successTitle),
      ).toBeTruthy();
      const dashboardLink = screen.getByRole("button", {
        name: enMessages.Auth.verifyEmail.goToDashboard,
      });
      expect(dashboardLink.getAttribute("href")).toBe("/dashboard");
    });

    it("verifies token passed directly in URL", async () => {
      mockVerifyEmail.mockResolvedValueOnce({
        data: { status: true },
        error: null,
      });

      render(<VerifyEmailCard token="verify-token-abc" />);

      await waitFor(() => {
        expect(mockVerifyEmail).toHaveBeenCalledWith({
          query: { token: "verify-token-abc" },
        });
      });

      expect(
        await screen.findByText(enMessages.Auth.verifyEmail.successTitle),
      ).toBeTruthy();
    });
  });
});
