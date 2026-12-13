"use client";

import { useState } from "react";
import { LogOutIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { mapAuthErrorCode } from "@/features/auth/auth.schemas";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";

/**
 * Interactive sign-out button calling Better Auth signOut and returning to localized sign-in.
 */
export function SignOutButton() {
  const router = useRouter();
  const t = useTranslations("Dashboard");
  const tErrors = useTranslations("Auth.errors");
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);

    try {
      const result = await authClient.signOut();
      if (result?.error) {
        toast.add({
          type: "error",
          title: tErrors(mapAuthErrorCode(result.error.code)),
        });
        return;
      }

      toast.add({ type: "info", title: t("signOutSuccess") });
      router.push("/sign-in");
      router.refresh();
    } catch {
      toast.add({ type: "error", title: tErrors("GENERIC_ERROR") });
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 sm:min-h-9"
      onClick={handleSignOut}
      disabled={isSigningOut}
    >
      {isSigningOut ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <LogOutIcon data-icon="inline-start" aria-hidden="true" />
      )}
      <span>{isSigningOut ? t("signingOut") : t("signOut")}</span>
    </Button>
  );
}
