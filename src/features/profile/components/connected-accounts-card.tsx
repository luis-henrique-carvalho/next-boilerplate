"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  KeyRoundIcon,
  Link2Icon,
  ShieldAlertIcon,
  UnlinkIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { Typography } from "@/components/ui/typography";
import {
  mapProfileErrorCode,
  type ConnectedAccountDTO,
} from "@/features/profile/profile.schemas";
import { useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth/auth-client";

interface ConnectedAccountsCardProps {
  initialAccounts: ConnectedAccountDTO[];
  googleOAuthEnabled: boolean;
}

/**
 * Client card displaying linked authentication providers with safe Google link/unlink controls.
 */
export function ConnectedAccountsCard({
  initialAccounts,
  googleOAuthEnabled,
}: ConnectedAccountsCardProps) {
  const t = useTranslations("Profile.accounts");
  const tErrors = useTranslations("Profile.errors");
  const locale = useLocale();
  const router = useRouter();

  const [accounts, setAccounts] =
    useState<ConnectedAccountDTO[]>(initialAccounts);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const googleAccount = accounts.find((item) => item.providerId === "google");
  const isSoleAccount = accounts.length <= 1;

  function getProviderLabel(providerId: string): string {
    if (providerId === "credential") {
      return t("credentialLabel");
    }
    if (providerId === "google") {
      return t("googleLabel");
    }
    return t("unknownProvider", { provider: providerId });
  }

  async function handleLinkGoogle() {
    setServerError(null);
    setLinkingGoogle(true);

    try {
      const response = await authClient.linkSocial({
        provider: "google",
        callbackURL: `/${locale}/profile`,
      });

      if (response.error) {
        setServerError(tErrors(mapProfileErrorCode(response.error.code)));
        setLinkingGoogle(false);
      }
    } catch {
      setServerError(tErrors("GENERIC"));
      setLinkingGoogle(false);
    }
  }

  async function handleUnlinkAccount(account: ConnectedAccountDTO) {
    if (isSoleAccount) {
      setServerError(tErrors("FAILED_TO_UNLINK_LAST_ACCOUNT"));
      return;
    }

    setServerError(null);
    setUnlinkingId(account.id);

    try {
      const response = await authClient.unlinkAccount({
        accountId: account.accountId,
      });

      if (response.error) {
        setServerError(tErrors(mapProfileErrorCode(response.error.code)));
        return;
      }

      setAccounts((prev) => prev.filter((item) => item.id !== account.id));
      toast.add({
        type: "success",
        title: t("unlinkSuccessToast"),
      });
      router.refresh();
    } catch {
      setServerError(tErrors("GENERIC"));
    } finally {
      setUnlinkingId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {serverError ? (
          <Alert variant="destructive">
            <AlertCircleIcon aria-hidden="true" />
            <AlertTitle>{serverError}</AlertTitle>
            <AlertDescription>{t("description")}</AlertDescription>
          </Alert>
        ) : null}

        {isSoleAccount && accounts.length > 0 ? (
          <Alert>
            <ShieldAlertIcon aria-hidden="true" />
            <AlertTitle>{t("soleMethodWarningTitle")}</AlertTitle>
            <AlertDescription>{t("soleMethodWarning")}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col">
          {accounts.map((account, index) => {
            const isCredential = account.providerId === "credential";
            const isUnlinkingThis = unlinkingId === account.id;

            return (
              <div key={account.id}>
                {index > 0 ? <Separator className="my-3" /> : null}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <KeyRoundIcon className="size-4" aria-hidden="true" />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {getProviderLabel(account.providerId)}
                      </span>
                      <Badge variant="default">{t("connectedBadge")}</Badge>
                    </div>
                  </div>

                  {!isCredential ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSoleAccount || isUnlinkingThis}
                      onClick={() => handleUnlinkAccount(account)}
                    >
                      {isUnlinkingThis ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <UnlinkIcon
                          aria-hidden="true"
                          data-icon="inline-start"
                        />
                      )}
                      <span>
                        {isUnlinkingThis
                          ? t("unlinkingButton")
                          : t("unlinkButton")}
                      </span>
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}

          {!googleAccount ? (
            <div>
              {accounts.length > 0 ? <Separator className="my-3" /> : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Link2Icon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {t("googleLabel")}
                      </span>
                      <Badge variant="outline">{t("notConnectedBadge")}</Badge>
                    </div>
                    {!googleOAuthEnabled ? (
                      <Typography variant="muted" className="mt-1 text-xs">
                        {t("googleUnavailableHint")}
                      </Typography>
                    ) : null}
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!googleOAuthEnabled || linkingGoogle}
                  onClick={handleLinkGoogle}
                >
                  {linkingGoogle ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <Link2Icon aria-hidden="true" data-icon="inline-start" />
                  )}
                  <span>
                    {linkingGoogle
                      ? t("linkingGoogleButton")
                      : t("linkGoogleButton")}
                  </span>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
