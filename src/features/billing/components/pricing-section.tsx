"use client";

import { useState } from "react";
import { ArrowRightIcon, CheckIcon, SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Typography } from "@/components/ui/typography";
import type { BillingInterval } from "@/features/billing/billing.schemas";
import { Link } from "@/i18n/navigation";

interface PricingSectionProps {
  trialDays: number;
  isAuthenticated: boolean;
}

const FREE_FEATURE_KEYS = ["f1", "f2", "f3"] as const;

/**
 * Interactive localized Pricing section comparing Free and Pro plans with Monthly/Annual toggle.
 */
export function PricingSection({
  trialDays,
  isAuthenticated,
}: PricingSectionProps) {
  const t = useTranslations("Billing");
  const [interval, setInterval] = useState<BillingInterval>("month");

  const ctaHref = isAuthenticated ? "/billing" : "/sign-up";
  const proPrice =
    interval === "month"
      ? t("plans.pro.priceMonthly")
      : t("plans.pro.priceAnnual");
  const proPeriod =
    interval === "month"
      ? t("plans.pro.periodMonth")
      : t("plans.pro.periodYear");

  function renderProBadge() {
    if (trialDays > 0) {
      return (
        <Badge variant="default">
          <SparklesIcon data-icon="inline-start" aria-hidden="true" />
          {t("plans.pro.trialBadge", { days: trialDays })}
        </Badge>
      );
    }
    if (interval === "year") {
      return <Badge variant="secondary">{t("plans.pro.annualSavings")}</Badge>;
    }
    return null;
  }

  return (
    <section id="pricing" className="border-t bg-muted/20 py-16 md:py-20">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div className="flex max-w-2xl flex-col gap-3">
            <Badge variant="secondary" className="w-fit">
              {t("pricing.badge")}
            </Badge>
            <Typography variant="h2" className="font-semibold">
              {t("pricing.heading")}
            </Typography>
            <Typography variant="muted" className="text-base">
              {t("pricing.subtitle")}
            </Typography>
          </div>

          <Tabs
            value={interval}
            onValueChange={(value) => {
              if (value === "month" || value === "year") {
                setInterval(value);
              }
            }}
          >
            <TabsList>
              <TabsTrigger value="month">
                {t("billingToggle.monthly")}
              </TabsTrigger>
              <TabsTrigger value="year">
                {t("billingToggle.annual")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Card className="flex flex-col">
            <CardHeader>
              <CardTitle>{t("plans.free.name")}</CardTitle>
              <CardDescription>{t("plans.free.description")}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-6">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-semibold tabular-nums">
                  {t("plans.free.priceMonthly")}
                </span>
                <span className="text-sm text-muted-foreground">
                  {t("plans.free.period")}
                </span>
              </div>

              <ul className="flex flex-col gap-2.5 text-sm text-muted-foreground">
                {FREE_FEATURE_KEYS.map((key) => (
                  <li key={key} className="flex items-center gap-2">
                    <CheckIcon
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>{t(`plans.free.features.${key}`)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter className="mt-auto">
              <Button
                variant="outline"
                className="w-full"
                render={<Link href={ctaHref} />}
                nativeButton={false}
              >
                <span>
                  {isAuthenticated
                    ? t("plans.free.ctaAuth")
                    : t("plans.free.ctaGuest")}
                </span>
              </Button>
            </CardFooter>
          </Card>

          <Card className="flex flex-col border-primary/40 shadow-sm">
            <CardHeader>
              <CardTitle>{t("plans.pro.name")}</CardTitle>
              <CardAction>{renderProBadge()}</CardAction>
              <CardDescription>{t("plans.pro.description")}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-6">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-semibold tabular-nums">
                  {proPrice}
                </span>
                <span className="text-sm text-muted-foreground">
                  {proPeriod}
                </span>
              </div>

              {trialDays > 0 ? (
                <Typography variant="muted" className="text-sm">
                  {t("plans.pro.trialEligibleNote", { days: trialDays })}
                </Typography>
              ) : null}
            </CardContent>
            <CardFooter className="mt-auto">
              <Button
                className="w-full"
                render={<Link href={ctaHref} />}
                nativeButton={false}
              >
                <span>
                  {isAuthenticated
                    ? t("plans.pro.ctaAuth")
                    : t("plans.pro.ctaGuest")}
                </span>
                <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    </section>
  );
}
