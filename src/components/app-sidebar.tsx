"use client";

import type { ComponentProps } from "react";
import {
  BookOpenIcon,
  CircleUserRoundIcon,
  CreditCardIcon,
  HomeIcon,
  LayoutDashboardIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { NavMain } from "@/components/nav-main";
import { NavSecondary } from "@/components/nav-secondary";
import { NavUser } from "@/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Link, usePathname } from "@/i18n/navigation";
import type { SessionUser } from "@/lib/auth/session.types";
import { getAppConfig } from "@/lib/shared/app-config";

interface AppSidebarProps extends ComponentProps<typeof Sidebar> {
  user: SessionUser;
}

/**
 * Authenticated application sidebar composed from Shadcn dashboard-01 primitives.
 */
export function AppSidebar({ user, ...props }: AppSidebarProps) {
  const pathname = usePathname();
  const tCommon = useTranslations("Common");
  const tDashboard = useTranslations("Dashboard");

  const navMain = [
    {
      title: tDashboard("sidebar.dashboard"),
      url: "/dashboard",
      icon: <LayoutDashboardIcon aria-hidden="true" />,
      isActive: pathname === "/dashboard",
    },
    {
      title: tCommon("nav.profile"),
      url: "/profile",
      icon: <CircleUserRoundIcon aria-hidden="true" />,
      isActive: pathname === "/profile",
    },
    {
      title: tCommon("nav.billing"),
      url: "/billing",
      icon: <CreditCardIcon aria-hidden="true" />,
      isActive: pathname === "/billing",
    },
  ];

  const navSecondary = [
    {
      title: tDashboard("sidebar.home"),
      url: "/",
      icon: <HomeIcon aria-hidden="true" />,
    },
  ];

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="data-[slot=sidebar-menu-button]:p-1.5!"
              render={<Link href="/dashboard" />}
            >
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <BookOpenIcon className="size-4" aria-hidden="true" />
              </div>
              <span className="text-base font-semibold">
                {tCommon("brandName", { appName: getAppConfig().name })}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={navMain} />
        <NavSecondary items={navSecondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  );
}
