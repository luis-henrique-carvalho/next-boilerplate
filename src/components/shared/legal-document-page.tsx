import type { Metadata } from "next";
import { ArrowLeftIcon, BookOpenIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { resolveAppLocale, routing } from "@/i18n/routing";
import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { ModeToggle } from "@/components/shared/mode-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Typography } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { getAppConfig } from "@/lib/shared/app-config";

export interface LegalDocumentPageProps {
  documentKey: "terms" | "privacy";
  sectionKeys: readonly string[];
}

/**
 * Builds localized metadata with hreflang alternates for a legal document route.
 */
export async function buildLegalMetadata(
  locale: string,
  documentKey: "terms" | "privacy",
): Promise<Metadata> {
  const resolvedLocale = resolveAppLocale(locale);
  const [t, tCommon] = await Promise.all([
    getTranslations({
      locale: resolvedLocale,
      namespace: `Legal.${documentKey}.metadata`,
    }),
    getTranslations({
      locale: resolvedLocale,
      namespace: "Common",
    }),
  ]);

  const appConfig = getAppConfig();
  const title = t("title", { appName: appConfig.name });
  const description = t("description", { appName: appConfig.name });
  const languages = Object.fromEntries(
    routing.locales.map((loc) => [loc, `/${loc}/${documentKey}`]),
  );

  return {
    title,
    description,
    alternates: {
      canonical: `/${resolvedLocale}/${documentKey}`,
      languages,
    },
    openGraph: {
      title,
      description,
      url: `/${resolvedLocale}/${documentKey}`,
      siteName: tCommon("brandName", { appName: appConfig.name }),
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
 * Shared localized Server Component layout for public legal boilerplate pages (/terms, /privacy).
 */
export async function LegalDocumentPage({
  documentKey,
  sectionKeys,
}: LegalDocumentPageProps) {
  const [tCommon, tLegal] = await Promise.all([
    getTranslations("Common"),
    getTranslations("Legal"),
  ]);

  const appConfig = getAppConfig();
  const currentYear = new Date().getFullYear();

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight text-foreground"
          >
            <BookOpenIcon className="size-5 text-primary" aria-hidden="true" />
            <span>{tCommon("brandName", { appName: appConfig.name })}</span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LocaleSwitcher />
            <ModeToggle />
            <Button
              variant="ghost"
              size="sm"
              render={<Link href="/" />}
              nativeButton={false}
            >
              <ArrowLeftIcon data-icon="inline-start" aria-hidden="true" />
              <span className="hidden sm:inline">{tLegal("backHome")}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 md:py-14">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col items-start gap-3">
            <Badge variant="secondary">{tLegal(`${documentKey}.badge`)}</Badge>
            <Typography
              variant="h1"
              className="text-3xl font-semibold sm:text-4xl"
            >
              {tLegal(`${documentKey}.title`)}
            </Typography>
            <Typography variant="lead" className="text-base sm:text-lg">
              {tLegal(`${documentKey}.subtitle`, { appName: appConfig.name })}
            </Typography>
            <Typography variant="muted" className="text-xs">
              {tLegal("lastUpdatedLabel")}: {tLegal("lastUpdatedDate")}
            </Typography>
          </div>

          <Card className="bg-muted/30">
            <CardContent className="py-4 text-sm text-muted-foreground">
              {tLegal("boilerplateNote")}
            </CardContent>
          </Card>

          <Separator />

          <div className="flex flex-col gap-4">
            {sectionKeys.map((sectionKey) => (
              <Card key={sectionKey}>
                <CardHeader>
                  <CardTitle className="text-lg">
                    {tLegal(`${documentKey}.sections.${sectionKey}.title`)}
                  </CardTitle>
                  <CardDescription className="text-sm leading-relaxed text-foreground/80">
                    {tLegal(`${documentKey}.sections.${sectionKey}.body`, {
                      appName: appConfig.name,
                      legalEmail: appConfig.legalEmail,
                      privacyEmail: appConfig.privacyEmail,
                    })}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </main>

      <footer className="border-t bg-background">
        <div className="mx-auto flex w-full max-w-4xl flex-col items-start justify-between gap-4 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-6">
          <span>
            © {currentYear} {tCommon("brandName", { appName: appConfig.name })}
          </span>
          <nav
            aria-label={tLegal(`${documentKey}.badge`)}
            className="flex items-center gap-4"
          >
            <Link
              href="/terms"
              className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              {tCommon("legal.terms")}
            </Link>
            <Link
              href="/privacy"
              className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              {tCommon("legal.privacy")}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
