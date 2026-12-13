"use client";

import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon, CheckCircle2Icon } from "lucide-react";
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
  FieldSeparator,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import {
  createSignInSchema,
  mapAuthErrorCode,
  normalizeAuthCallbackPath,
  type SignInInput,
} from "@/features/auth/auth.schemas";
import { GoogleAuthButton } from "@/features/auth/components/google-auth-button";
import { UnverifiedEmailAlert } from "@/features/auth/components/unverified-email-alert";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";
import { getAppConfig } from "@/lib/shared/app-config";

interface SignInFormProps {
  callbackUrl?: string;
  resetSuccess?: boolean;
}

/**
 * Shadcn login-03 sign-in card with Google OAuth, email/password validation, and unverified email resend UX.
 */
export function SignInForm({
  callbackUrl,
  resetSuccess = false,
}: SignInFormProps) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("Auth.signIn");
  const tReset = useTranslations("Auth.resetPassword");
  const tValidation = useTranslations("Auth.validation");
  const tErrors = useTranslations("Auth.errors");

  const [formError, setFormError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendDone, setResendDone] = useState(false);
  const appName = getAppConfig().name;

  const resolver = useMemo(
    () => zodResolver(createSignInSchema((key) => tValidation(key))),
    [tValidation],
  );

  const form = useForm<SignInInput>({
    resolver,
    defaultValues: { email: "", password: "" },
  });

  const { isSubmitting } = form.formState;
  const targetPath = normalizeAuthCallbackPath(callbackUrl);

  async function onSubmit(values: SignInInput) {
    setFormError(null);
    setUnverifiedEmail(null);
    setResendDone(false);

    try {
      const result = await authClient.signIn.email({
        email: values.email,
        password: values.password,
        callbackURL: `/${locale}${targetPath}`,
      });

      if (result?.error) {
        const errorKey = mapAuthErrorCode(result.error.code);
        if (errorKey === "EMAIL_NOT_VERIFIED") {
          setUnverifiedEmail(values.email);
          return;
        }
        setFormError(tErrors(errorKey));
        return;
      }

      router.push(targetPath);
      router.refresh();
    } catch {
      setFormError(tErrors("GENERIC_ERROR"));
    }
  }

  async function handleResendVerification() {
    if (!unverifiedEmail || isResending) return;

    setIsResending(true);
    setFormError(null);
    try {
      const result = await authClient.sendVerificationEmail({
        email: unverifiedEmail,
        callbackURL: `/${locale}/verify-email?verified=1`,
      });
      if (result?.error) {
        setFormError(tErrors(mapAuthErrorCode(result.error.code)));
        return;
      }
      setResendDone(true);
      toast.add({ type: "success", title: t("resendSuccess") });
    } catch {
      setFormError(tErrors("GENERIC_ERROR"));
    } finally {
      setIsResending(false);
    }
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-xl">{t("title", { appName })}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>

      <CardContent>
        <form
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
        >
          {resetSuccess && !formError && !unverifiedEmail ? (
            <Alert>
              <CheckCircle2Icon aria-hidden="true" />
              <AlertTitle>{tReset("successTitle")}</AlertTitle>
              <AlertDescription>{t("resetSuccessBanner")}</AlertDescription>
            </Alert>
          ) : null}

          {formError ? (
            <Alert variant="destructive">
              <AlertCircleIcon aria-hidden="true" />
              <AlertTitle>{formError}</AlertTitle>
            </Alert>
          ) : null}

          {unverifiedEmail ? (
            <UnverifiedEmailAlert
              isResending={isResending}
              resendDone={resendDone}
              onResend={handleResendVerification}
            />
          ) : null}

          <FieldGroup>
            <Field>
              <GoogleAuthButton
                label={t("googleButton")}
                callbackPath={targetPath}
                disabled={isSubmitting}
                onError={setFormError}
              />
            </Field>

            <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
              {t("divider")}
            </FieldSeparator>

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
                    enterKeyHint="next"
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

            <Controller
              name="password"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor={field.name}>
                      {t("passwordLabel")}
                    </FieldLabel>
                    <Link
                      href="/forgot-password"
                      className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {t("forgotPassword")}
                    </Link>
                  </div>
                  <Input
                    {...field}
                    id={field.name}
                    type="password"
                    autoComplete="current-password"
                    enterKeyHint="done"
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
                {t("noAccount")} <Link href="/sign-up">{t("signUpLink")}</Link>
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
