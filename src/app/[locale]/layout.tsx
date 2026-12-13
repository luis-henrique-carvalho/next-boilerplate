import "../globals.css";
import type { Metadata } from "next";
import { Google_Sans_Flex, Source_Code_Pro } from "next/font/google";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { loadMessages, pickMessages } from "@/i18n/messages";
import { routing } from "@/i18n/routing";
import { getAppConfig } from "@/lib/shared/app-config";
import { getAppUrl } from "@/lib/shared/app-url";

const googleSansFlex = Google_Sans_Flex({
  subsets: ["latin"],
  variable: "--font-google-sans-flex",
  display: "swap",
  adjustFontFallback: false,
});

const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  variable: "--font-source-code-pro",
  display: "swap",
});

/**
 * Pre-renders static route params for every configured locale.
 */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/**
 * Resolves localized metadata for the active locale segment.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = hasLocale(routing.locales, locale)
    ? locale
    : routing.defaultLocale;

  const t = await getTranslations({
    locale: resolvedLocale,
    namespace: "Landing.metadata",
  });
  const appName = getAppConfig().name;
  const title = t("title", { appName });
  const description = t("description", { appName });

  return {
    metadataBase: new URL(getAppUrl()),
    title,
    description,
    alternates: {
      canonical: `/${resolvedLocale}`,
      languages: {
        en: "/en",
        "pt-BR": "/pt-BR",
      },
    },
    openGraph: {
      title,
      description,
      url: `/${resolvedLocale}`,
      siteName: appName,
      locale: resolvedLocale === "pt-BR" ? "pt_BR" : "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

/**
 * Localized root layout configuring HTML language, Intl context, tooltips, and toasts.
 */
export default async function LocaleLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = pickMessages(await loadMessages(locale), [
    "Common",
    "Billing",
    "Errors",
  ]);

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${googleSansFlex.variable} ${sourceCodePro.variable}`}
    >
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <NextIntlClientProvider messages={messages}>
            <TooltipProvider>
              {children}
              <Toaster />
            </TooltipProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
