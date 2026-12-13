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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import {
  createResetPasswordSchema,
  mapAuthErrorCode,
  type ResetPasswordInput,
} from "@/features/auth/auth.schemas";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";
import { getAppConfig } from "@/lib/shared/app-config";

interface ResetPasswordFormProps {
  token?: string;
  errorCode?: string;
}

/**
 * Password-reset confirmation card validating token presence and submitting a new password.
 */
export function ResetPasswordForm({
  token,
  errorCode,
}: ResetPasswordFormProps) {
  const router = useRouter();
  const t = useTranslations("Auth.resetPassword");
  const tValidation = useTranslations("Auth.validation");
  const tErrors = useTranslations("Auth.errors");

  const [formError, setFormError] = useState<string | null>(null);
  const appName = getAppConfig().name;

  const resolver = useMemo(
    () => zodResolver(createResetPasswordSchema((key) => tValidation(key))),
    [tValidation],
  );

  const form = useForm<ResetPasswordInput>({
    resolver,
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const { isSubmitting } = form.formState;

  async function onSubmit(values: ResetPasswordInput) {
    if (!token) {
      return;
    }

    setFormError(null);

    try {
      const result = await authClient.resetPassword({
        newPassword: values.password,
        token,
      });

      if (result?.error) {
        setFormError(tErrors(mapAuthErrorCode(result.error.code)));
        return;
      }

      toast.add({
        type: "success",
        title: t("successTitle"),
        description: t("successDescription"),
      });
      router.push("/sign-in?reset=success");
    } catch {
      setFormError(tErrors("GENERIC_ERROR"));
    }
  }

  if (errorCode || !token) {
    const errorDescription = errorCode
      ? tErrors(mapAuthErrorCode(errorCode))
      : t("invalidTokenDescription");

    return (
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">{t("title")}</CardTitle>
          <CardDescription>{t("description", { appName })}</CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <Alert variant="destructive">
            <AlertCircleIcon aria-hidden="true" />
            <AlertTitle>{t("invalidTokenTitle")}</AlertTitle>
            <AlertDescription>{errorDescription}</AlertDescription>
          </Alert>

          <Button
            className="min-h-10 w-full"
            render={<Link href="/forgot-password" />}
            nativeButton={false}
          >
            {t("requestNewLink")}
          </Button>

          <Button
            variant="outline"
            className="min-h-10 w-full"
            render={<Link href="/sign-in" />}
            nativeButton={false}
          >
            {t("backToSignIn")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-xl">{t("title")}</CardTitle>
        <CardDescription>{t("description", { appName })}</CardDescription>
      </CardHeader>

      <CardContent>
        <form
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
        >
          {formError ? (
            <Alert variant="destructive">
              <AlertCircleIcon aria-hidden="true" />
              <AlertTitle>{formError}</AlertTitle>
            </Alert>
          ) : null}

          <FieldGroup>
            <Controller
              name="password"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>
                    {t("passwordLabel")}
                  </FieldLabel>
                  <Input
                    {...field}
                    id={field.name}
                    type="password"
                    autoComplete="new-password"
                    enterKeyHint="next"
                    placeholder={t("passwordPlaceholder")}
                    aria-invalid={fieldState.invalid}
                    disabled={isSubmitting}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : null}
                </Field>
              )}
            />

            <Controller
              name="confirmPassword"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={field.name}>
                    {t("confirmPasswordLabel")}
                  </FieldLabel>
                  <Input
                    {...field}
                    id={field.name}
                    type="password"
                    autoComplete="new-password"
                    enterKeyHint="done"
                    placeholder={t("confirmPasswordPlaceholder")}
                    aria-invalid={fieldState.invalid}
                    disabled={isSubmitting}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : null}
                </Field>
              )}
            />

            <Field>
              <Button
                type="submit"
                className="min-h-10 w-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
                <span>{isSubmitting ? t("submitting") : t("submit")}</span>
              </Button>
              <FieldDescription className="text-center">
                <Link href="/sign-in">{t("backToSignIn")}</Link>
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
