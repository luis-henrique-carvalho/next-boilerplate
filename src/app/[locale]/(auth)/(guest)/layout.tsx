import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { redirectIfAuthenticated } from "@/lib/auth/session.server";

/**
 * Guest-only auth layout redirecting already-authenticated users to the localized dashboard.
 */
export default async function GuestAuthLayout({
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
  await redirectIfAuthenticated(locale);

  return children;
}
