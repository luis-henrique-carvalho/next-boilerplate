"use client";

import { useState, useTransition } from "react";
import { CheckCircle2Icon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Spinner } from "@/components/ui/spinner";
import { Typography } from "@/components/ui/typography";
import { toast } from "@/components/ui/toast";
import type {
  BillingInterval,
  EntitlementDTO,
} from "@/features/billing/billing.schemas";
import {
  createCheckoutAction,
  openBillingPortalAction,
} from "@/features/billing/server/billing.actions";
import { ProUpgradeCard } from "./pro-upgrade-card";

interface BillingPlanCardsProps {
  entitlement: EntitlementDTO;
  locale: string;
  checkoutStatus?: "success" | "canceled" | null;
}

function formatIsoDate(iso: string | null, locale: string): string | null {
  if (!iso) {
    return null;
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/**
 * Interactive Billing & Plans workspace cards for Checkout upgrade and Customer Portal access.
 */
export function BillingPlanCards({
  entitlement,
  locale,
  checkoutStatus = null,
}: BillingPlanCardsProps) {
  const t = useTranslations("Billing");
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [isPending, startTransition] = useTransition();
  const isBusy = isPending || isRedirecting;

  const formattedPeriodEnd = formatIsoDate(
    entitlement.currentPeriodEnd,
    locale,
  );
  const formattedTrialEnd = formatIsoDate(entitlement.trialEndsAt, locale);

  function handleUpgrade() {
    startTransition(async () => {
      try {
        const result = await createCheckoutAction({ interval });
        if (!result.ok) {
          toast.add({
            type: "error",
            title: t(`errors.${result.errorCode}`),
          });
          return;
        }
        setIsRedirecting(true);
        window.location.assign(result.url);
      } catch {
        toast.add({
          type: "error",
          title: t("errors.GENERIC"),
        });
      }
    });
  }

  function handleOpenPortal() {
    startTransition(async () => {
      try {
        const result = await openBillingPortalAction();
        if (!result.ok) {
          toast.add({
            type: "error",
            title: t(`errors.${result.errorCode}`),
          });
          return;
        }
        setIsRedirecting(true);
        window.location.assign(result.url);
      } catch {
        toast.add({
          type: "error",
          title: t("errors.GENERIC"),
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {checkoutStatus === "success" ? (
        <Alert>
          <CheckCircle2Icon aria-hidden="true" />
          <AlertTitle>{t("banners.checkoutSuccessTitle")}</AlertTitle>
          <AlertDescription>
            {t("banners.checkoutSuccessDescription")}
          </AlertDescription>
        </Alert>
      ) : null}

      {checkoutStatus === "canceled" ? (
        <Alert>
          <InfoIcon aria-hidden="true" />
          <AlertTitle>{t("banners.checkoutCanceledTitle")}</AlertTitle>
          <AlertDescription>
            {t("banners.checkoutCanceledDescription")}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>{t("currentPlan.heading")}</CardTitle>
            <CardAction>
              <Badge variant={entitlement.isPro ? "default" : "secondary"}>
                {t(`statuses.${entitlement.status}`)}
              </Badge>
            </CardAction>
            <CardDescription>{t("currentPlan.description")}</CardDescription>
          </CardHeader>
          <Separator />
          <CardContent>
            <dl className="flex flex-col gap-4 text-sm">
              <div className="flex flex-col gap-1">
                <dt className="text-xs font-medium text-muted-foreground">
                  {t("currentPlan.planLabel")}
                </dt>
                <dd className="font-medium text-foreground">
                  {entitlement.planKey === "pro"
                    ? t("plans.pro.name")
                    : t("plans.free.name")}
                </dd>
              </div>

              {entitlement.billingInterval ? (
                <div className="flex flex-col gap-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {t("currentPlan.intervalLabel")}
                  </dt>
                  <dd className="font-medium text-foreground">
                    {t(`intervals.${entitlement.billingInterval}`)}
                  </dd>
                </div>
              ) : null}

              {formattedTrialEnd && entitlement.isTrialing ? (
                <div className="flex flex-col gap-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {t("currentPlan.trialEndsLabel")}
                  </dt>
                  <dd className="font-medium text-foreground">
                    {formattedTrialEnd}
                  </dd>
                </div>
              ) : null}

              {formattedPeriodEnd ? (
                <div className="flex flex-col gap-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {t("currentPlan.renewalLabel")}
                  </dt>
                  <dd className="font-medium text-foreground">
                    {formattedPeriodEnd}
                  </dd>
                </div>
              ) : null}

              {entitlement.cancelAtPeriodEnd ? (
                <Typography variant="muted" className="text-xs">
                  {t("currentPlan.cancelNotice")}
                </Typography>
              ) : null}
            </dl>
          </CardContent>
          {entitlement.hasStripeCustomer ? (
            <CardFooter className="mt-auto">
              <Button
                variant="outline"
                disabled={isBusy}
                onClick={handleOpenPortal}
              >
                {isBusy ? (
                  <Spinner aria-hidden="true" />
                ) : (
                  <ExternalLinkIcon
                    data-icon="inline-start"
                    aria-hidden="true"
                  />
                )}
                {isBusy
                  ? t("currentPlan.openingPortal")
                  : t("currentPlan.manageButton")}
              </Button>
            </CardFooter>
          ) : null}
        </Card>

        {!entitlement.isPro ? (
          <ProUpgradeCard
            entitlement={entitlement}
            interval={interval}
            isPending={isBusy}
            onIntervalChange={setInterval}
            onUpgrade={handleUpgrade}
          />
        ) : null}
      </div>
    </div>
  );
}
