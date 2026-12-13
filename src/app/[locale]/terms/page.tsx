import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import {
  LegalDocumentPage,
  buildLegalMetadata,
} from "@/components/shared/legal-document-page";
import { resolveAppLocale } from "@/i18n/routing";

const TERMS_SECTION_KEYS = [
  "acceptance",
  "accounts",
  "billing",
  "acceptableUse",
  "liability",
  "contact",
] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildLegalMetadata(locale, "terms");
}

/**
 * Public localized Terms of Service page.
 */
export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(resolveAppLocale(locale));

  return (
    <LegalDocumentPage documentKey="terms" sectionKeys={TERMS_SECTION_KEYS} />
  );
}
