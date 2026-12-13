"use client";

import { useState } from "react";
import { AlertCircleIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { mapProfileErrorCode } from "@/features/profile/profile.schemas";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";

interface DeleteAccountCardProps {
  hasCredentialAccount: boolean;
}

/**
 * Danger Zone card allowing an authenticated user to permanently delete their account
 * after explicit confirmation, cascading session/account removal and redirecting to sign-in.
 */
export function DeleteAccountCard({
  hasCredentialAccount,
}: DeleteAccountCardProps) {
  const t = useTranslations("Profile.deleteAccount");
  const tErrors = useTranslations("Profile.errors");
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setPassword("");
      setConfirmText("");
      setValidationError(null);
      setServerError(null);
    }
  }

  async function handleConfirmDelete() {
    setValidationError(null);
    setServerError(null);

    if (hasCredentialAccount) {
      if (!password.trim()) {
        setValidationError(t("passwordRequiredError"));
        return;
      }
    } else if (confirmText.trim() !== t("confirmKeyword")) {
      setValidationError(t("confirmTextMismatchError"));
      return;
    }

    setIsDeleting(true);

    try {
      const response = await authClient.deleteUser(
        hasCredentialAccount ? { password } : {},
      );

      if (response.error) {
        setServerError(tErrors(mapProfileErrorCode(response.error.code)));
        setIsDeleting(false);
        return;
      }

      toast.add({
        type: "success",
        title: t("successToast"),
      });
      setOpen(false);
      router.replace("/sign-in");
      router.refresh();
    } catch {
      setServerError(tErrors("GENERIC"));
      setIsDeleting(false);
    }
  }

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog open={open} onOpenChange={handleOpenChange}>
          <AlertDialogTrigger
            render={
              <Button type="button" variant="destructive">
                <Trash2Icon aria-hidden="true" data-icon="inline-start" />
                <span>{t("triggerButton")}</span>
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("dialogTitle")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("dialogDescription")}
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="flex flex-col gap-4">
              {serverError ? (
                <Alert variant="destructive">
                  <AlertCircleIcon aria-hidden="true" />
                  <AlertTitle>{serverError}</AlertTitle>
                  <AlertDescription>{t("dialogDescription")}</AlertDescription>
                </Alert>
              ) : null}

              {hasCredentialAccount ? (
                <Field data-invalid={Boolean(validationError)}>
                  <FieldLabel htmlFor="delete-account-password">
                    {t("passwordLabel")}
                  </FieldLabel>
                  <Input
                    id="delete-account-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder={t("passwordPlaceholder")}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    aria-invalid={Boolean(validationError)}
                    disabled={isDeleting}
                  />
                  {validationError ? (
                    <FieldError errors={[{ message: validationError }]} />
                  ) : null}
                </Field>
              ) : (
                <Field data-invalid={Boolean(validationError)}>
                  <FieldLabel htmlFor="delete-account-confirm-text">
                    {t("confirmTextLabel")}
                  </FieldLabel>
                  <Input
                    id="delete-account-confirm-text"
                    type="text"
                    placeholder={t("confirmTextPlaceholder")}
                    value={confirmText}
                    onChange={(event) => setConfirmText(event.target.value)}
                    aria-invalid={Boolean(validationError)}
                    disabled={isDeleting}
                  />
                  {validationError ? (
                    <FieldError errors={[{ message: validationError }]} />
                  ) : null}
                </Field>
              )}
            </div>

            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeleting}>
                {t("cancelButton")}
              </AlertDialogCancel>
              <Button
                type="button"
                variant="destructive"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
              >
                {isDeleting ? <Spinner data-icon="inline-start" /> : null}
                <span>
                  {isDeleting ? t("deletingButton") : t("confirmButton")}
                </span>
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
