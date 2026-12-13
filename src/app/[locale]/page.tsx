import {
  ArrowRightIcon,
  BookOpenIcon,
  DatabaseIcon,
  FileTextIcon,
  GlobeIcon,
  KeyRoundIcon,
  LanguagesIcon,
  MailCheckIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Typography } from "@/components/ui/typography";
import { getConfiguredTrialDays } from "@/features/billing/billing.plans";
import { PricingSection } from "@/features/billing/components/pricing-section";
import { LandingHeader } from "@/features/landing/components/landing-header";
import { Link } from "@/i18n/navigation";
import { resolveAppLocale } from "@/i18n/routing";
import { getCurrentSession } from "@/lib/session.server";

const PREVIEW_ROWS = [
  { key: "sources", icon: FileTextIcon },
  { key: "synthesis", icon: LanguagesIcon },
  { key: "privacy", icon: ShieldCheckIcon },
] as const;

const CAPABILITY_CARDS = [
  { key: "auth", icon: KeyRoundIcon },
  { key: "localization", icon: GlobeIcon },
  { key: "workflows", icon: MailCheckIcon },
  { key: "persistence", icon: DatabaseIcon },
] as const;

const WORKFLOW_STEPS = ["step1", "step2", "step3"] as const;

/**
 * Localized landing page entry route rendered inside the [locale] layout.
 */
export default async function LocaleHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(resolveAppLocale(locale));

  const [tCommon, tLanding, session] = await Promise.all([
    getTranslations("Common"),
    getTranslations("Landing"),
    getCurrentSession(),
  ]);
  const trialDays = getConfiguredTrialDays();

  const currentYear = new Date().getFullYear();

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <LandingHeader />

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col items-start gap-6 lg:col-span-7">
            <Badge variant="secondary">{tLanding("hero.badge")}</Badge>

            <Typography
              variant="h1"
              className="text-3xl font-semibold sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]"
            >
              {tLanding("hero.title")}
            </Typography>

            <Typography
              variant="lead"
              className="max-w-xl text-base sm:text-lg"
            >
              {tLanding("hero.subtitle")}
            </Typography>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Button
                size="lg"
                className="min-h-11 px-5"
                render={<Link href="/sign-up" />}
                nativeButton={false}
              >
                <span>{tLanding("hero.primaryCta")}</span>
                <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="min-h-11 px-5"
                render={<Link href="/sign-in" />}
                nativeButton={false}
              >
                {tLanding("hero.secondaryCta")}
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle>{tLanding("hero.previewTitle")}</CardTitle>
                <CardAction>
                  <Badge variant="outline">
                    {tLanding("hero.previewStatus")}
                  </Badge>
                </CardAction>
              </CardHeader>
              <Separator />
              <CardContent className="flex flex-col gap-4">
                {PREVIEW_ROWS.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.key} className="flex items-start gap-3">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                        <Icon className="size-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Typography variant="small" className="block">
                          {tLanding(`hero.previewItems.${row.key}.title`)}
                        </Typography>
                        <Typography variant="muted" className="text-xs">
                          {tLanding(`hero.previewItems.${row.key}.meta`)}
                        </Typography>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </section>

        <section id="features" className="border-t bg-muted/30 py-16 md:py-20">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 sm:px-6">
            <div className="flex max-w-2xl flex-col gap-3">
              <Typography variant="h2" className="font-semibold">
                {tLanding("capabilities.heading")}
              </Typography>
              <Typography variant="muted" className="text-base">
                {tLanding("capabilities.subtitle")}
              </Typography>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {CAPABILITY_CARDS.map((item) => {
                const Icon = item.icon;
                return (
                  <Card key={item.key}>
                    <CardHeader>
                      <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-muted text-foreground">
                        <Icon className="size-4" aria-hidden="true" />
                      </div>
                      <CardTitle>
                        {tLanding(`capabilities.items.${item.key}.title`)}
                      </CardTitle>
                      <CardDescription>
                        {tLanding(`capabilities.items.${item.key}.description`)}
                      </CardDescription>
                    </CardHeader>
                    <CardFooter className="mt-auto">
                      <Badge variant="secondary">
                        {tLanding(`capabilities.items.${item.key}.tag`)}
                      </Badge>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        <section id="workflow" className="py-16 md:py-20">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 sm:px-6">
            <Typography variant="h2" className="font-semibold">
              {tLanding("steps.heading")}
            </Typography>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {WORKFLOW_STEPS.map((stepKey) => (
                <Card key={stepKey}>
                  <CardHeader>
                    <Badge variant="outline">
                      {tLanding(`steps.items.${stepKey}.number`)}
                    </Badge>
                    <CardTitle className="pt-2">
                      {tLanding(`steps.items.${stepKey}.title`)}
                    </CardTitle>
                    <CardDescription>
                      {tLanding(`steps.items.${stepKey}.description`)}
                    </CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <PricingSection
          trialDays={trialDays}
          isAuthenticated={Boolean(session)}
        />

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 md:py-20">
          <Card className="bg-muted/40">
            <CardHeader className="items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex max-w-xl flex-col gap-2">
                <CardTitle className="text-xl sm:text-2xl">
                  {tLanding("cta.title")}
                </CardTitle>
                <CardDescription>{tLanding("cta.description")}</CardDescription>
              </div>
              <Button
                size="lg"
                className="mt-3 min-h-11 shrink-0 px-5 sm:mt-0"
                render={<Link href="/sign-up" />}
                nativeButton={false}
              >
                <span>{tLanding("cta.button")}</span>
                <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
            </CardHeader>
          </Card>
        </section>
      </main>

      <footer className="border-t bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <BookOpenIcon className="size-4 text-primary" aria-hidden="true" />
            <span>{tCommon("brandName")}</span>
            <span className="font-normal text-muted-foreground">
              {tLanding("footer.tagline")}
            </span>
          </div>
          <Typography variant="muted">
            {tLanding("footer.copyright", { year: currentYear })}
          </Typography>
        </div>
      </footer>
    </div>
  );
}
