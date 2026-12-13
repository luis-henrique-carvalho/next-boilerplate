import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import {
  LegalDocumentPage,
  buildLegalMetadata,
} from "@/components/shared/legal-document-page";
import { resolveAppLocale } from "@/i18n/routing";

const PRIVACY_SECTION_KEYS = [
  "collection",
  "usage",
  "processors",
  "retention",
  "security",
  "contact",
] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildLegalMetadata(locale, "privacy");
}

/**
 * Public localized Privacy Policy page.
 */
export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(resolveAppLocale(locale));

  return (
    <LegalDocumentPage
      documentKey="privacy"
      sectionKeys={PRIVACY_SECTION_KEYS}
    />
  );
}
