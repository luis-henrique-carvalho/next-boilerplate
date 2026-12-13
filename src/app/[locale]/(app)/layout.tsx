import type { CSSProperties, ReactNode } from "react";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { loadMessages, pickMessages } from "@/i18n/messages";
import { routing } from "@/i18n/routing";
import { requireAuthenticatedSession } from "@/lib/auth/session.server";

/**
 * Shared protected layout enforcing an authenticated session and rendering the dashboard-01 sidebar shell.
 */
export default async function AppGroupLayout({
  children,
  params,
}: Readonly<{
  children: ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const session = await requireAuthenticatedSession(locale);
  const messages = pickMessages(await loadMessages(locale), [
    "Common",
    "Dashboard",
    "Profile",
    "Billing",
    "Auth",
    "Errors",
  ]);

  return (
    <NextIntlClientProvider messages={messages}>
      <SidebarProvider
        style={
          {
            "--sidebar-width": "calc(var(--spacing) * 72)",
            "--header-height": "calc(var(--spacing) * 12)",
          } as CSSProperties
        }
      >
        <AppSidebar variant="inset" user={session.user} />
        <SidebarInset>
          <SiteHeader />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </NextIntlClientProvider>
  );
}
