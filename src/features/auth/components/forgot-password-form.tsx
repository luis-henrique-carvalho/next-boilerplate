"use client";

import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon, MailCheckIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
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
import {
  createForgotPasswordSchema,
  mapAuthErrorCode,
  type ForgotPasswordInput,
} from "@/features/auth/auth.schemas";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";

/**
 * Password-reset request card calling Better Auth's native `requestPasswordReset`.
 */
export function ForgotPasswordForm() {
  const locale = useLocale();
  const t = useTranslations("Auth.forgotPassword");
  const tValidation = useTranslations("Auth.validation");
  const tErrors = useTranslations("Auth.errors");

  const [formError, setFormError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const resolver = useMemo(
    () => zodResolver(createForgotPasswordSchema((key) => tValidation(key))),
    [tValidation],
  );

  const form = useForm<ForgotPasswordInput>({
    resolver,
    defaultValues: {
      email: "",
    },
  });

  const { isSubmitting } = form.formState;

  async function onSubmit(values: ForgotPasswordInput) {
    setFormError(null);

    try {
      const result = await authClient.requestPasswordReset({
        email: values.email,
        redirectTo: `/${locale}/reset-password`,
      });

      if (result?.error) {
        setFormError(tErrors(mapAuthErrorCode(result.error.code)));
        return;
      }

      setSubmittedEmail(values.email);
    } catch {
      setFormError(tErrors("GENERIC_ERROR"));
    }
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-xl">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>

      <CardContent>
        {submittedEmail ? (
          <div className="flex flex-col gap-5">
            <Alert>
              <MailCheckIcon aria-hidden="true" />
              <AlertTitle>{t("sentTitle")}</AlertTitle>
              <AlertDescription>
                {t("sentDescription", { email: submittedEmail })}
              </AlertDescription>
            </Alert>

            <Button
              variant="outline"
              className="min-h-10 w-full"
              render={<Link href="/sign-in" />}
              nativeButton={false}
            >
              {t("backToSignIn")}
            </Button>
          </div>
        ) : (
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
                name="email"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("emailLabel")}
                    </FieldLabel>
                    <Input
                      {...field}
                      id={field.name}
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="none"
                      enterKeyHint="done"
                      placeholder={t("emailPlaceholder")}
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
        )}
      </CardContent>
    </Card>
  );
}
