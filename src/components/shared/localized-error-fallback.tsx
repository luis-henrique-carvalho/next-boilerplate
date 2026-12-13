"use client";

import { useEffect } from "react";
import { RotateCcwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Typography } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { reportClientError } from "@/lib/observability/client-reporter";

export interface LocalizedErrorFallbackProps {
  error: Error & { digest?: string };
  reset: () => void;
  scope?: "runtime" | "app";
}

/**
 * Shared localized error boundary fallback with safe retry and return-home actions.
 */
export function LocalizedErrorFallback({
  error,
  reset,
  scope = "runtime",
}: LocalizedErrorFallbackProps) {
  const t = useTranslations("Errors");

  useEffect(() => {
    reportClientError(error, { scope, digest: error.digest });
  }, [error, scope]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <Badge variant="outline">{t(`${scope}.badge`)}</Badge>
          <CardTitle className="pt-2 text-xl">{t(`${scope}.title`)}</CardTitle>
          <CardDescription>{t(`${scope}.description`)}</CardDescription>
        </CardHeader>
        {error.digest ? (
          <CardContent>
            <Typography variant="muted" className="font-mono text-xs">
              {t(`${scope}.referenceLabel`)}: {error.digest}
            </Typography>
          </CardContent>
        ) : null}
        <CardFooter className="flex flex-wrap gap-3">
          <Button type="button" onClick={reset}>
            <RotateCcwIcon data-icon="inline-start" aria-hidden="true" />
            <span>{t(`${scope}.retry`)}</span>
          </Button>
          <Button
            variant="outline"
            render={<Link href="/" />}
            nativeButton={false}
          >
            {t(`${scope}.backHome`)}
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
