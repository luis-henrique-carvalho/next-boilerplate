// shadcn-ignore: thin App Router wrapper delegating to ResetPasswordForm
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";
import { resolveAppLocale } from "@/i18n/routing";
import { getAppConfig } from "@/lib/shared/app-config";

/**
 * Resolves localized metadata for the reset-password route.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: resolveAppLocale(locale),
    namespace: "Auth.resetPassword",
  });

  return {
    title: t("title"),
    description: t("description", { appName: getAppConfig().name }),
  };
}

/**
 * Localized guest-only reset-password page.
 */
export default async function ResetPasswordPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ locale }, resolvedSearch] = await Promise.all([
    params,
    searchParams,
  ]);
  setRequestLocale(resolveAppLocale(locale));

  const token =
    typeof resolvedSearch.token === "string" ? resolvedSearch.token : undefined;
  const errorCode =
    typeof resolvedSearch.error === "string" ? resolvedSearch.error : undefined;

  return <ResetPasswordForm token={token} errorCode={errorCode} />;
}
