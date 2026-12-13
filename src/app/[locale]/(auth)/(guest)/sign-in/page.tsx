// shadcn-ignore: thin App Router wrapper delegating to SignInForm
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { resolveAppLocale } from "@/i18n/routing";
import { getAppConfig } from "@/lib/shared/app-config";

/**
 * Resolves localized metadata for the sign-in route.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: resolveAppLocale(locale),
    namespace: "Auth.signIn",
  });

  return {
    title: t("title", { appName: getAppConfig().name }),
    description: t("description"),
  };
}

/**
 * Localized guest-only sign-in page.
 */
export default async function SignInPage({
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

  const callbackUrl =
    typeof resolvedSearch.callbackUrl === "string"
      ? resolvedSearch.callbackUrl
      : undefined;
  const resetSuccess = resolvedSearch.reset === "success";

  return <SignInForm callbackUrl={callbackUrl} resetSuccess={resetSuccess} />;
}
