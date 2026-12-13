// shadcn-ignore: Server Component page layout composing Shadcn feature cards
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { ActiveSessionsCard } from "@/features/profile/components/active-sessions-card";
import { ChangePasswordForm } from "@/features/profile/components/change-password-form";
import { ConnectedAccountsCard } from "@/features/profile/components/connected-accounts-card";
import { DeleteAccountCard } from "@/features/profile/components/delete-account-card";
import { ProfileDetailsForm } from "@/features/profile/components/profile-details-form";
import { ProfileOverviewCard } from "@/features/profile/components/profile-overview-card";
import { getProfileSecurityData } from "@/features/profile/server/profile-queries.server";
import { resolveAppLocale, routing } from "@/i18n/routing";
import { requireAuthenticatedSession } from "@/lib/auth/session.server";
import { getAppConfig } from "@/lib/shared/app-config";

/**
 * Resolves localized metadata for the protected user profile route.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: resolveAppLocale(locale),
    namespace: "Profile.metadata",
  });

  return {
    title: t("title", { appName: getAppConfig().name }),
    description: t("description"),
  };
}

/**
 * Protected user profile page for managing display name, avatar, password,
 * active sessions, connected OAuth accounts, and self-service account deletion.
 */
export default async function ProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const session = await requireAuthenticatedSession(locale);
  const [tProfile, securityData] = await Promise.all([
    getTranslations("Profile"),
    getProfileSecurityData(),
  ]);

  const hasCredentialAccount = securityData.accounts.some(
    (account) => account.providerId === "credential",
  );

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6 lg:px-6">
      <PageHeader
        title={tProfile("title")}
        description={tProfile("subtitle")}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-5">
          <ProfileOverviewCard user={session.user} locale={locale} />
          <ConnectedAccountsCard
            initialAccounts={securityData.accounts}
            googleOAuthEnabled={securityData.googleOAuthEnabled}
          />
        </div>
        <div className="flex flex-col gap-6 lg:col-span-7">
          <ProfileDetailsForm user={session.user} />
          <ChangePasswordForm />
          <ActiveSessionsCard initialSessions={securityData.sessions} />
          <DeleteAccountCard hasCredentialAccount={hasCredentialAccount} />
        </div>
      </div>
    </main>
  );
}
