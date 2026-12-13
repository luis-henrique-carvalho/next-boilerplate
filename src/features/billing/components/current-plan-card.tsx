import { ArrowRightIcon, CreditCardIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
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
import type { EntitlementDTO } from "@/features/billing/billing.schemas";
import { Link } from "@/i18n/navigation";
import { Typography } from "@/components/ui/typography";

interface CurrentPlanCardProps {
  entitlement: EntitlementDTO;
  locale: string;
}

/**
 * Compact Dashboard summary card displaying the User's current Plan and Subscription status.
 */
export async function CurrentPlanCard({
  entitlement,
  locale,
}: CurrentPlanCardProps) {
  const t = await getTranslations("Billing");

  const renewalDate = entitlement.currentPeriodEnd
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
        new Date(entitlement.currentPeriodEnd),
      )
    : null;

  return (
    <Card className="flex flex-col lg:col-span-7">
      <CardHeader>
        <div className="flex items-center gap-2">
          <CreditCardIcon className="size-4 text-primary" aria-hidden="true" />
          <CardTitle>{t("currentPlan.heading")}</CardTitle>
        </div>
        <CardAction>
          <Badge variant={entitlement.isPro ? "default" : "secondary"}>
            {t(`statuses.${entitlement.status}`)}
          </Badge>
        </CardAction>
        <CardDescription>{t("currentPlan.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-muted-foreground">
            {t("currentPlan.planLabel")}
          </span>
          <span className="font-medium text-foreground">
            {entitlement.planKey === "pro"
              ? t("plans.pro.name")
              : t("plans.free.name")}
          </span>
        </div>

        {renewalDate ? (
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">
              {t("currentPlan.renewalLabel")}
            </span>
            <span className="font-medium text-foreground">{renewalDate}</span>
          </div>
        ) : entitlement.trialEligible ? (
          <Typography variant="muted" className="text-xs">
            {t("plans.pro.trialEligibleNote", { days: entitlement.trialDays })}
          </Typography>
        ) : null}
      </CardContent>
      <CardFooter className="mt-auto">
        <Button
          variant="outline"
          render={<Link href="/billing" />}
          nativeButton={false}
        >
          <span>{t("currentPlan.upgradeLink")}</span>
          <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
        </Button>
      </CardFooter>
    </Card>
  );
}
