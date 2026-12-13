"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon, CheckCircle2Icon, MailCheckIcon } from "lucide-react";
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import {
  createResendVerificationSchema,
  mapAuthErrorCode,
  type ResendVerificationInput,
} from "@/features/auth/auth.schemas";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";

interface VerifyEmailCardProps {
  email?: string;
  verified?: boolean;
  token?: string;
  errorCode?: string;
}

type VerificationStatus = "pending" | "checking" | "verified" | "error";

function resolveInitialStatus(
  verified: boolean,
  errorCode?: string,
  token?: string,
): VerificationStatus {
  if (verified) return "verified";
  if (errorCode) return "error";
  if (token) return "checking";
  return "pending";
}

/**
 * Email verification status and resend card supporting token checks, callback state, and resend requests.
 */
export function VerifyEmailCard({
  email,
  verified = false,
  token,
  errorCode,
}: VerifyEmailCardProps) {
  const locale = useLocale();
  const t = useTranslations("Auth.verifyEmail");
  const tSignIn = useTranslations("Auth.signIn");
  const tValidation = useTranslations("Auth.validation");
  const tErrors = useTranslations("Auth.errors");

  const [status, setStatus] = useState<VerificationStatus>(() =>
    resolveInitialStatus(verified, errorCode, token),
  );
  const [verifyError, setVerifyError] = useState<string | null>(() =>
    errorCode ? tErrors(mapAuthErrorCode(errorCode)) : null,
  );
  const [resendError, setResendError] = useState<string | null>(null);
  const [resendSuccess, setResendSuccess] = useState(false);

  const attemptedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      verified ||
      errorCode ||
      !token ||
      attemptedTokenRef.current === token
    ) {
      return;
    }
    attemptedTokenRef.current = token;

    void (async () => {
      try {
        const result = await authClient.verifyEmail({ query: { token } });
        if (result?.error) {
          setVerifyError(tErrors(mapAuthErrorCode(result.error.code)));
          setStatus("error");
          return;
        }
        setStatus("verified");
      } catch {
        setVerifyError(tErrors("GENERIC_ERROR"));
        setStatus("error");
      }
    })();
  }, [errorCode, tErrors, token, verified]);

  const resolver = useMemo(
    () =>
      zodResolver(createResendVerificationSchema((key) => tValidation(key))),
    [tValidation],
  );

  const form = useForm<ResendVerificationInput>({
    resolver,
    defaultValues: { email: email ?? "" },
  });

  const { isSubmitting } = form.formState;

  async function onResendSubmit(values: ResendVerificationInput) {
    setResendError(null);
    setResendSuccess(false);

    try {
      const result = await authClient.sendVerificationEmail({
        email: values.email,
        callbackURL: `/${locale}/verify-email?verified=1`,
      });
      if (result?.error) {
        setResendError(tErrors(mapAuthErrorCode(result.error.code)));
        return;
      }
      setResendSuccess(true);
      toast.add({ type: "success", title: t("resendSuccess") });
    } catch {
      setResendError(tErrors("GENERIC_ERROR"));
    }
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-xl">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {status === "checking" ? (
          <Alert>
            <Spinner />
            <AlertTitle>{t("checkingTitle")}</AlertTitle>
            <AlertDescription>{t("checkingDescription")}</AlertDescription>
          </Alert>
        ) : null}

        {status === "verified" ? (
          <div className="flex flex-col gap-4">
            <Alert>
              <CheckCircle2Icon aria-hidden="true" />
              <AlertTitle>{t("successTitle")}</AlertTitle>
              <AlertDescription>{t("successDescription")}</AlertDescription>
            </Alert>
            <Button
              className="min-h-10 w-full"
              render={<Link href="/dashboard" />}
              nativeButton={false}
            >
              {t("goToDashboard")}
            </Button>
          </div>
        ) : null}

        {status === "error" || status === "pending" ? (
          <>
            {status === "error" ? (
              <Alert variant="destructive">
                <AlertCircleIcon aria-hidden="true" />
                <AlertTitle>{t("errorTitle")}</AlertTitle>
                <AlertDescription>
                  {verifyError ?? t("errorDescription")}
                </AlertDescription>
              </Alert>
            ) : (
              <Alert>
                <MailCheckIcon aria-hidden="true" />
                <AlertTitle>{t("sentTitle")}</AlertTitle>
                <AlertDescription>
                  {email ? t("sentDescription", { email }) : t("description")}
                </AlertDescription>
              </Alert>
            )}

            {resendSuccess ? (
              <Alert>
                <CheckCircle2Icon aria-hidden="true" />
                <AlertTitle>{t("resendSuccess")}</AlertTitle>
              </Alert>
            ) : null}

            {resendError ? (
              <Alert variant="destructive">
                <AlertCircleIcon aria-hidden="true" />
                <AlertTitle>{resendError}</AlertTitle>
              </Alert>
            ) : null}

            <form
              noValidate
              onSubmit={form.handleSubmit(onResendSubmit)}
              className="flex flex-col gap-4"
            >
              <FieldGroup>
                <Controller
                  name="email"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={field.name}>
                        {t("resendLabel")}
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
                        placeholder={tSignIn("emailPlaceholder")}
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
                    <span>
                      {isSubmitting ? t("resendingButton") : t("resendButton")}
                    </span>
                  </Button>
                </Field>
              </FieldGroup>
            </form>

            <Button
              variant="ghost"
              className="min-h-10 w-full"
              render={<Link href="/sign-in" />}
              nativeButton={false}
            >
              {t("backToSignIn")}
            </Button>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
