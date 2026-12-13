"use client";

import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function SectionCards() {
  const t = useTranslations("Dashboard.cards");
  const format = useFormatter();

  return (
    <div className="grid grid-cols-1 gap-4 px-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs lg:px-6 @xl/main:grid-cols-2 @5xl/main:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("revenue.title")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {format.number(1250, { style: "currency", currency: "USD" })}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              <TrendingUpIcon aria-hidden="true" />
              {t("revenue.trend")}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {t("revenue.headline")}{" "}
            <TrendingUpIcon className="size-4" aria-hidden="true" />
          </div>
          <div className="text-muted-foreground">
            {t("revenue.description")}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("customers.title")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {format.number(1234)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              <TrendingDownIcon aria-hidden="true" />
              {t("customers.trend")}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {t("customers.headline")}{" "}
            <TrendingDownIcon className="size-4" aria-hidden="true" />
          </div>
          <div className="text-muted-foreground">
            {t("customers.description")}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("accounts.title")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {format.number(45678)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              <TrendingUpIcon aria-hidden="true" />
              {t("accounts.trend")}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {t("accounts.headline")}{" "}
            <TrendingUpIcon className="size-4" aria-hidden="true" />
          </div>
          <div className="text-muted-foreground">
            {t("accounts.description")}
          </div>
        </CardFooter>
      </Card>
      <Card className="@container/card">
        <CardHeader>
          <CardDescription>{t("growth.title")}</CardDescription>
          <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
            {format.number(0.045, {
              style: "percent",
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })}
          </CardTitle>
          <CardAction>
            <Badge variant="outline">
              <TrendingUpIcon aria-hidden="true" />
              {t("growth.trend")}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="flex-col items-start gap-1.5 text-sm">
          <div className="line-clamp-1 flex gap-2 font-medium">
            {t("growth.headline")}{" "}
            <TrendingUpIcon className="size-4" aria-hidden="true" />
          </div>
          <div className="text-muted-foreground">{t("growth.description")}</div>
        </CardFooter>
      </Card>
    </div>
  );
}
