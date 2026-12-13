"use client";

import { useState } from "react";
import {
  CheckCircle2Icon,
  CircleUserRoundIcon,
  ClockIcon,
  CreditCardIcon,
  EllipsisVerticalIcon,
  LogOutIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { mapAuthErrorCode } from "@/features/auth/auth.schemas";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";
import type { SessionUser } from "@/lib/auth/session.types";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "U";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Sidebar footer user profile menu with verification badge and Better Auth sign-out.
 */
export function NavUser({ user }: { user: SessionUser }) {
  const { isMobile } = useSidebar();
  const router = useRouter();
  const t = useTranslations("Dashboard");
  const tCommon = useTranslations("Common");
  const tErrors = useTranslations("Auth.errors");
  const [isSigningOut, setIsSigningOut] = useState(false);

  const initials = getInitials(user.name);
  const avatarSrc = user.image ?? undefined;

  async function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);

    try {
      const result = await authClient.signOut();
      if (result?.error) {
        toast.add({
          type: "error",
          title: tErrors(mapAuthErrorCode(result.error.code)),
        });
        return;
      }

      toast.add({ type: "info", title: t("signOutSuccess") });
      router.push("/sign-in");
      router.refresh();
    } catch {
      toast.add({ type: "error", title: tErrors("GENERIC_ERROR") });
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="aria-expanded:bg-sidebar-accent aria-expanded:text-sidebar-accent-foreground"
              />
            }
          >
            <Avatar className="size-8 rounded-lg">
              <AvatarImage src={avatarSrc} alt={user.name} />
              <AvatarFallback className="rounded-lg bg-sidebar-primary/15 font-medium text-sidebar-primary group-hover/menu-button:bg-sidebar-accent-foreground/20 group-hover/menu-button:text-sidebar-accent-foreground group-aria-expanded/menu-button:bg-sidebar-accent-foreground/20 group-aria-expanded/menu-button:text-sidebar-accent-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs opacity-75">{user.email}</span>
            </div>
            <EllipsisVerticalIcon className="ml-auto" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-60"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex flex-col gap-2 px-2 py-2 text-left text-sm">
                  <div className="flex items-center gap-2">
                    <Avatar className="size-8 rounded-lg">
                      <AvatarImage src={avatarSrc} alt={user.name} />
                      <AvatarFallback className="rounded-lg">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">{user.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </div>
                  </div>
                  <Badge
                    variant={user.emailVerified ? "secondary" : "outline"}
                    className="w-fit"
                  >
                    {user.emailVerified ? (
                      <CheckCircle2Icon
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                    ) : (
                      <ClockIcon data-icon="inline-start" aria-hidden="true" />
                    )}
                    {user.emailVerified
                      ? t("verifiedBadge")
                      : t("unverifiedBadge")}
                  </Badge>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => router.push("/profile")}>
                <CircleUserRoundIcon aria-hidden="true" />
                {t("sidebar.account")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/billing")}>
                <CreditCardIcon aria-hidden="true" />
                {tCommon("nav.billing")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={isSigningOut}
              onClick={handleSignOut}
            >
              {isSigningOut ? (
                <Spinner aria-hidden="true" />
              ) : (
                <LogOutIcon aria-hidden="true" />
              )}
              {isSigningOut ? t("signingOut") : t("signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
