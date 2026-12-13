"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  LaptopIcon,
  LogOutIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { Typography } from "@/components/ui/typography";
import {
  formatUserAgent,
  mapProfileErrorCode,
  type ActiveSessionDTO,
} from "@/features/profile/profile.schemas";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";

interface ActiveSessionsCardProps {
  initialSessions: ActiveSessionDTO[];
}

/**
 * Client card displaying active Better Auth sessions with per-session and bulk revocation.
 */
export function ActiveSessionsCard({
  initialSessions,
}: ActiveSessionsCardProps) {
  const t = useTranslations("Profile.sessions");
  const tErrors = useTranslations("Profile.errors");
  const locale = useLocale();
  const router = useRouter();

  const [sessions, setSessions] = useState<ActiveSessionDTO[]>(initialSessions);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const otherSessions = sessions.filter((session) => !session.isCurrent);

  function formatDate(isoDate: string): string {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(isoDate));
  }

  async function handleRevokeSession(session: ActiveSessionDTO) {
    setServerError(null);
    setRevokingId(session.id);

    try {
      const response = await authClient.revokeSession({
        token: session.token,
      });

      if (response.error) {
        setServerError(tErrors(mapProfileErrorCode(response.error.code)));
        return;
      }

      setSessions((prev) => prev.filter((item) => item.id !== session.id));
      toast.add({
        type: "success",
        title: t("revokeSuccessToast"),
      });
      router.refresh();
    } catch {
      setServerError(tErrors("GENERIC"));
    } finally {
      setRevokingId(null);
    }
  }

  async function handleRevokeOtherSessions() {
    setServerError(null);
    setRevokingAll(true);

    try {
      const response = await authClient.revokeOtherSessions();

      if (response.error) {
        setServerError(tErrors(mapProfileErrorCode(response.error.code)));
        return;
      }

      setSessions((prev) => prev.filter((item) => item.isCurrent));
      toast.add({
        type: "success",
        title: t("revokeAllSuccessToast"),
      });
      router.refresh();
    } catch {
      setServerError(tErrors("GENERIC"));
    } finally {
      setRevokingAll(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
        {otherSessions.length > 0 ? (
          <CardAction>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={revokingAll || revokingId !== null}
              onClick={handleRevokeOtherSessions}
            >
              {revokingAll ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <LogOutIcon aria-hidden="true" data-icon="inline-start" />
              )}
              <span>
                {revokingAll ? t("revokingAllButton") : t("revokeAllButton")}
              </span>
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {serverError ? (
          <Alert variant="destructive">
            <AlertCircleIcon aria-hidden="true" />
            <AlertTitle>{serverError}</AlertTitle>
            <AlertDescription>{t("description")}</AlertDescription>
          </Alert>
        ) : null}

        {sessions.length === 0 ? (
          <Empty className="border py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldCheckIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col">
            {sessions.map((session, index) => {
              const deviceLabel =
                formatUserAgent(session.userAgent) ?? t("unknownDevice");
              const ipLabel = t("ipLabel", {
                ip: session.ipAddress || t("unknownIp"),
              });
              const expiresLabel = t("expiresLabel", {
                date: formatDate(session.expiresAt),
              });
              const isRevokingThis = revokingId === session.id;

              return (
                <div key={session.id}>
                  {index > 0 ? <Separator className="my-3" /> : null}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <LaptopIcon className="size-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-foreground">
                            {deviceLabel}
                          </span>
                          <Badge
                            variant={session.isCurrent ? "default" : "outline"}
                          >
                            {session.isCurrent
                              ? t("currentBadge")
                              : t("otherBadge")}
                          </Badge>
                        </div>
                        <Typography
                          variant="muted"
                          className="mt-1 truncate text-xs"
                        >
                          {ipLabel} · {expiresLabel}
                        </Typography>
                      </div>
                    </div>

                    {!session.isCurrent ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isRevokingThis || revokingAll}
                        onClick={() => handleRevokeSession(session)}
                      >
                        {isRevokingThis ? (
                          <Spinner data-icon="inline-start" />
                        ) : null}
                        <span>
                          {isRevokingThis
                            ? t("revokingButton")
                            : t("revokeButton")}
                        </span>
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
