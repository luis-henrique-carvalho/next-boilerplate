import { CheckCircle2Icon, ClockIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { AppLocale } from "@/i18n/routing";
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

interface ProfileOverviewCardProps {
  user: SessionUser;
  locale: AppLocale;
}

/**
 * Server card displaying the authenticated user's avatar, email, verification badge, and locale.
 */
export async function ProfileOverviewCard({
  user,
  locale,
}: ProfileOverviewCardProps) {
  const [tOverview, tCommon] = await Promise.all([
    getTranslations("Profile.overview"),
    getTranslations("Common"),
  ]);

  const initials = getInitials(user.name);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-4">
          <Avatar className="size-14 rounded-xl">
            <AvatarImage src={user.image ?? undefined} alt={user.name} />
            <AvatarFallback className="rounded-xl bg-primary/15 text-base font-semibold text-primary">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <CardTitle className="truncate">{user.name}</CardTitle>
            <CardDescription className="truncate">{user.email}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <Separator />
      <CardContent className="pt-6">
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {tOverview("statusLabel")}
            </dt>
            <dd>
              <Badge variant={user.emailVerified ? "default" : "outline"}>
                {user.emailVerified ? (
                  <CheckCircle2Icon aria-hidden="true" />
                ) : (
                  <ClockIcon aria-hidden="true" />
                )}
                <span>
                  {user.emailVerified
                    ? tOverview("verifiedBadge")
                    : tOverview("unverifiedBadge")}
                </span>
              </Badge>
            </dd>
          </div>

          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {tOverview("localeLabel")}
            </dt>
            <dd className="font-medium text-foreground">
              {tCommon(`locales.${locale}`)}
            </dd>
          </div>

          <div className="flex flex-col gap-1 sm:col-span-2">
            <dt className="text-xs font-medium text-muted-foreground">
              {tOverview("userIdLabel")}
            </dt>
            <dd className="font-mono text-xs break-all text-muted-foreground">
              {user.id}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
