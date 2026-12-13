"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import type { DashboardTableRow } from "@/components/data-table-schema";
import { ViewerTrafficPreview } from "@/components/data-table-viewer-preview";
import { Button } from "@/components/ui/button";
import type { ChartConfig } from "@/components/ui/chart";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useIsMobile } from "@/hooks/use-mobile";

const rawChartData = [
  { monthKey: "January", desktop: 186, mobile: 80 },
  { monthKey: "February", desktop: 305, mobile: 200 },
  { monthKey: "March", desktop: 237, mobile: 120 },
  { monthKey: "April", desktop: 73, mobile: 190 },
  { monthKey: "May", desktop: 209, mobile: 130 },
  { monthKey: "June", desktop: 214, mobile: 140 },
] as const;

const TYPE_VALUES = [
  "Cover page",
  "Table of contents",
  "Technical content",
  "Plain language",
  "Legal",
  "Visual",
  "Financial",
  "Research",
  "Planning",
  "Narrative",
] as const;

const STATUS_VALUES = ["Done", "In Process", "Not Started"] as const;

const DEFAULT_REVIEWERS = [
  "Eddie Lake",
  "Jamik Tashpulatov",
  "Emily Whalen",
] as const;

export function TableCellViewer({ item }: { item: DashboardTableRow }) {
  const tTable = useTranslations("Dashboard.table");
  const tChart = useTranslations("Dashboard.chart");
  const isMobile = useIsMobile();

  const chartConfig = React.useMemo<ChartConfig>(
    () => ({
      desktop: {
        label: tChart("series.desktop"),
        color: "var(--primary)",
      },
      mobile: {
        label: tChart("series.mobile"),
        color: "var(--primary)",
      },
    }),
    [tChart],
  );

  const chartData = React.useMemo(
    () =>
      rawChartData.map((entry) => ({
        month: tTable(`viewer.months.${entry.monthKey}`),
        desktop: entry.desktop,
        mobile: entry.mobile,
      })),
    [tTable],
  );

  const typeItems = React.useMemo(() => {
    const values: string[] = [...TYPE_VALUES];
    if (item.type && !values.includes(item.type)) {
      values.push(item.type);
    }
    return values.map((value) => ({
      value,
      label: tTable.has(`types.${value}`) ? tTable(`types.${value}`) : value,
    }));
  }, [item.type, tTable]);

  const statusItems = React.useMemo(() => {
    const values: string[] = [...STATUS_VALUES];
    if (item.status && !values.includes(item.status)) {
      values.push(item.status);
    }
    return values.map((value) => ({
      value,
      label: tTable.has(`statuses.${value}`)
        ? tTable(`statuses.${value}`)
        : value,
    }));
  }, [item.status, tTable]);

  const reviewerValue =
    item.reviewer === "Assign reviewer" ? undefined : item.reviewer;

  const reviewerItems = React.useMemo(() => {
    const values: string[] = [...DEFAULT_REVIEWERS];
    if (reviewerValue && !values.includes(reviewerValue)) {
      values.push(reviewerValue);
    }
    return values.map((value) => ({ label: value, value }));
  }, [reviewerValue]);

  return (
    <Drawer swipeDirection={isMobile ? "down" : "right"}>
      <DrawerTrigger
        render={
          <Button
            variant="link"
            className="w-fit px-0 text-left text-foreground"
          />
        }
      >
        {item.header}
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="gap-1">
          <DrawerTitle>{item.header}</DrawerTitle>
          <DrawerDescription>{tTable("viewer.description")}</DrawerDescription>
        </DrawerHeader>
        {/* shadcn-ignore: scroll */}
        <div className="flex flex-col gap-4 overflow-y-auto px-4 text-sm">
          {!isMobile && (
            <ViewerTrafficPreview
              chartConfig={chartConfig}
              chartData={chartData}
              trendSummary={tTable("viewer.trendSummary")}
              trendDetails={tTable("viewer.trendDetails")}
            />
          )}
          <form className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <Label htmlFor="header">{tTable("columns.header")}</Label>
              <Input id="header" defaultValue={item.header} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-3">
                <Label htmlFor="type">{tTable("columns.type")}</Label>
                <Select defaultValue={item.type} items={typeItems}>
                  <SelectTrigger id="type" className="w-full">
                    <SelectValue
                      placeholder={tTable("viewer.typePlaceholder")}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {typeItems.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-3">
                <Label htmlFor="status">{tTable("columns.status")}</Label>
                <Select defaultValue={item.status} items={statusItems}>
                  <SelectTrigger id="status" className="w-full">
                    <SelectValue
                      placeholder={tTable("viewer.statusPlaceholder")}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {statusItems.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-3">
                <Label htmlFor="target">{tTable("columns.target")}</Label>
                <Input id="target" defaultValue={item.target} />
              </div>
              <div className="flex flex-col gap-3">
                <Label htmlFor="limit">{tTable("columns.limit")}</Label>
                <Input id="limit" defaultValue={item.limit} />
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <Label htmlFor="reviewer">{tTable("columns.reviewer")}</Label>
              <Select defaultValue={reviewerValue} items={reviewerItems}>
                <SelectTrigger id="reviewer" className="w-full">
                  <SelectValue
                    placeholder={tTable("viewer.reviewerPlaceholder")}
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {reviewerItems.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </form>
        </div>
        <DrawerFooter>
          <Button>{tTable("viewer.submit")}</Button>
          <DrawerClose render={<Button variant="outline" />}>
            {tTable("viewer.done")}
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
