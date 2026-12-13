// shadcn-ignore: Server Component page layout composing Shadcn billing cards
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { BillingPlanCards } from "@/features/billing/components/billing-plan-cards";
import { getUserEntitlement } from "@/features/billing/server/billing-queries.server";
import { resolveAppLocale, routing } from "@/i18n/routing";
import { requireAuthenticatedSession } from "@/lib/auth/session.server";
import { getAppConfig } from "@/lib/shared/app-config";

/**
 * Resolves localized metadata for the protected billing route.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: resolveAppLocale(locale),
    namespace: "Billing.metadata",
  });

  return {
    title: t("title", { appName: getAppConfig().name }),
    description: t("description"),
  };
}

function resolveCheckoutStatus(
  checkout: string | undefined,
): "success" | "canceled" | null {
  if (checkout === "success") {
    return "success";
  }
  if (checkout === "canceled") {
    return "canceled";
  }
  return null;
}

/**
 * Localized protected billing & subscription management page.
 */
export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ checkout?: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);

  const session = await requireAuthenticatedSession(locale);
  const [entitlement, tBilling, resolvedSearchParams] = await Promise.all([
    getUserEntitlement(session.user.id),
    getTranslations("Billing"),
    searchParams,
  ]);

  const checkoutStatus = resolveCheckoutStatus(resolvedSearchParams.checkout);

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-4 md:py-6 lg:px-6">
      <PageHeader
        title={tBilling("title")}
        description={tBilling("subtitle")}
      />

      <BillingPlanCards
        entitlement={entitlement}
        locale={locale}
        checkoutStatus={checkoutStatus}
      />
    </main>
  );
}
