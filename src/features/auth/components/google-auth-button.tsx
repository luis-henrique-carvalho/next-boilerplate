"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import {
  mapAuthErrorCode,
  normalizeAuthCallbackPath,
} from "@/features/auth/auth.schemas";
import { authClient } from "@/lib/auth/auth-client";

interface GoogleAuthButtonProps {
  label: string;
  callbackPath?: string;
  disabled?: boolean;
  onError?: (message: string) => void;
}

/**
 * Native Better Auth Google OAuth trigger button with localized error handling.
 */
export function GoogleAuthButton({
  label,
  callbackPath = "/dashboard",
  disabled = false,
  onError,
}: GoogleAuthButtonProps) {
  const locale = useLocale();
  const tErrors = useTranslations("Auth.errors");
  const [isLoading, setIsLoading] = useState(false);

  async function handleGoogleSignIn() {
    if (isLoading || disabled) {
      return;
    }

    setIsLoading(true);
    try {
      const normalizedPath = normalizeAuthCallbackPath(callbackPath);
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: `/${locale}${normalizedPath}`,
      });

      if (result?.error) {
        const message = tErrors(mapAuthErrorCode(result.error.code));
        onError?.(message);
        toast.add({ type: "error", title: message });
        setIsLoading(false);
      }
    } catch {
      const message = tErrors("GENERIC_ERROR");
      onError?.(message);
      toast.add({ type: "error", title: message });
      setIsLoading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-10 w-full"
      disabled={disabled || isLoading}
      onClick={handleGoogleSignIn}
    >
      {isLoading ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <svg
          data-icon="inline-start"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />
        </svg>
      )}
      <span>{label}</span>
    </Button>
  );
}
