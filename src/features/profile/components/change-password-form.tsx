"use client";

import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import {
  createChangePasswordSchema,
  mapProfileErrorCode,
  type ChangePasswordInput,
} from "@/features/profile/profile.schemas";
import { authClient } from "@/lib/auth/auth-client";

/**
 * Form allowing the signed-in user to change their password via Better Auth.
 */
export function ChangePasswordForm() {
  const t = useTranslations("Profile.password");
  const tErrors = useTranslations("Profile.errors");
  const [serverError, setServerError] = useState<string | null>(null);

  const schema = useMemo(
    () =>
      createChangePasswordSchema({
        currentPasswordRequired: tErrors("currentPasswordRequired"),
        passwordMin: tErrors("passwordMin"),
        passwordsMismatch: tErrors("passwordsMismatch"),
      }),
    [tErrors],
  );

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
      revokeOtherSessions: true,
    },
  });

  async function onSubmit(values: ChangePasswordInput) {
    setServerError(null);

    try {
      const response = await authClient.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        revokeOtherSessions: values.revokeOtherSessions,
      });

      if (response.error) {
        setServerError(tErrors(mapProfileErrorCode(response.error.code)));
        return;
      }

      toast.add({
        type: "success",
        title: t("successToast"),
      });
      form.reset({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
        revokeOtherSessions: values.revokeOtherSessions,
      });
    } catch {
      setServerError(tErrors("GENERIC"));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            {serverError ? (
              <Alert variant="destructive">
                <AlertCircleIcon aria-hidden="true" />
                <AlertTitle>{serverError}</AlertTitle>
                <AlertDescription>{t("description")}</AlertDescription>
              </Alert>
            ) : null}

            <Controller
              control={form.control}
              name="currentPassword"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="current-password">
                    {t("currentPasswordLabel")}
                  </FieldLabel>
                  <Input
                    {...field}
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder={t("currentPasswordPlaceholder")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : null}
                </Field>
              )}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="newPassword"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="new-password">
                      {t("newPasswordLabel")}
                    </FieldLabel>
                    <Input
                      {...field}
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder={t("newPasswordPlaceholder")}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid ? (
                      <FieldError errors={[fieldState.error]} />
                    ) : null}
                  </Field>
                )}
              />

              <Controller
                control={form.control}
                name="confirmPassword"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="confirm-new-password">
                      {t("confirmPasswordLabel")}
                    </FieldLabel>
                    <Input
                      {...field}
                      id="confirm-new-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder={t("confirmPasswordPlaceholder")}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid ? (
                      <FieldError errors={[fieldState.error]} />
                    ) : null}
                  </Field>
                )}
              />
            </div>

            <Controller
              control={form.control}
              name="revokeOtherSessions"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id="revoke-other-sessions"
                    checked={field.value}
                    onCheckedChange={(checked) =>
                      field.onChange(checked === true)
                    }
                  />
                  <FieldLabel htmlFor="revoke-other-sessions">
                    {t("revokeOtherSessionsLabel")}
                  </FieldLabel>
                </Field>
              )}
            />

            <Button
              type="submit"
              className="w-fit"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting ? (
                <Spinner data-icon="inline-start" />
              ) : null}
              <span>
                {form.formState.isSubmitting
                  ? t("savingButton")
                  : t("submitButton")}
              </span>
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
