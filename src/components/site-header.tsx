"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { ModeToggle } from "@/components/shared/mode-toggle";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Typography } from "@/components/ui/typography";
import { SignOutButton } from "@/features/dashboard/components/sign-out-button";
import { usePathname } from "@/i18n/navigation";
import { getAppConfig } from "@/lib/shared/app-config";

const ROUTE_NAV_KEYS: Record<string, "dashboard" | "home" | "profile"> = {
  "/": "home",
  "/dashboard": "dashboard",
  "/profile": "profile",
};

function formatRouteSegment(pathname: string): string {
  const segment = pathname.split("/").filter(Boolean)[0];
  if (!segment) {
    return "";
  }

  return segment
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

interface SiteHeaderProps {
  title?: string;
  actions?: ReactNode;
}

/**
 * Dynamic top bar inside SidebarInset displaying sidebar toggle, active route title, language switcher, theme toggle, and sign-out.
 */
export function SiteHeader({ title, actions }: SiteHeaderProps) {
  const pathname = usePathname();
  const tCommon = useTranslations("Common");
  const tNav = useTranslations("Common.nav");

  const routeKey = ROUTE_NAV_KEYS[pathname];
  const resolvedTitle =
    title ??
    (routeKey
      ? tNav(routeKey)
      : formatRouteSegment(pathname) ||
        tCommon("brandName", { appName: getAppConfig().name }));

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mx-2 h-4 data-vertical:self-auto"
        />
        <Typography
          variant="small"
          as="span"
          className="hidden truncate text-base sm:inline"
        >
          {resolvedTitle}
        </Typography>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {actions}
          <LocaleSwitcher />
          <ModeToggle />
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
