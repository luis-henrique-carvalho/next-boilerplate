"use client";

import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircleIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { Alert, AlertTitle } from "@/components/ui/alert";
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
import {
  createSignUpSchema,
  mapAuthErrorCode,
  type SignUpInput,
} from "@/features/auth/auth.schemas";
import { GoogleAuthButton } from "@/features/auth/components/google-auth-button";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";

/**
 * Shadcn signup-03 registration card with Google OAuth and localized Zod validation.
 */
export function SignUpForm() {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("Auth.signUp");
  const tValidation = useTranslations("Auth.validation");
  const tErrors = useTranslations("Auth.errors");

  const [formError, setFormError] = useState<string | null>(null);

  const resolver = useMemo(
    () => zodResolver(createSignUpSchema((key) => tValidation(key))),
    [tValidation],
  );

  const form = useForm<SignUpInput>({
    resolver,
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  const { isSubmitting } = form.formState;

  async function onSubmit(values: SignUpInput) {
    setFormError(null);

    try {
      const result = await authClient.signUp.email({
        name: values.name,
        email: values.email,
        password: values.password,
        callbackURL: `/${locale}/verify-email?verified=1`,
      });

      if (result?.error) {
        setFormError(tErrors(mapAuthErrorCode(result.error.code)));
        return;
      }

      router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
    } catch {
      setFormError(tErrors("GENERIC_ERROR"));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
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
              <Field>
                <GoogleAuthButton
                  label={t("googleButton")}
                  disabled={isSubmitting}
                  onError={setFormError}
                />
              </Field>

              <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
                {t("divider")}
              </FieldSeparator>

              <Controller
                name="name"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={field.name}>
                      {t("nameLabel")}
                    </FieldLabel>
                    <Input
                      {...field}
                      id={field.name}
                      type="text"
                      autoComplete="name"
                      enterKeyHint="next"
                      placeholder={t("namePlaceholder")}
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
                  {t("hasAccount")}{" "}
                  <Link href="/sign-in">{t("signInLink")}</Link>
                </FieldDescription>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <FieldDescription className="px-4 text-center text-xs">
        {t("termsNotice")}
      </FieldDescription>
    </div>
  );
}
