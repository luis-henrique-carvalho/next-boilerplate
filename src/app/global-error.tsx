"use client";

import "./globals.css";
import { useEffect } from "react";
import { RotateCcwIcon } from "lucide-react";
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
import { reportClientError } from "@/lib/observability/client-reporter";

/**
 * Root-level fallback error boundary rendered when the root layout itself fails.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error, { scope: "global", digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-12 font-sans text-foreground antialiased">
        <Card className="w-full max-w-md">
          <CardHeader>
            <Badge variant="outline">500</Badge>
            <CardTitle className="pt-2 text-xl">Something went wrong</CardTitle>
            <CardDescription>
              A critical application error occurred. Reload the page or try
              again.
            </CardDescription>
          </CardHeader>
          {error.digest ? (
            <CardContent>
              <Typography variant="muted" className="font-mono text-xs">
                Error reference: {error.digest}
              </Typography>
            </CardContent>
          ) : null}
          <CardFooter className="flex flex-wrap gap-3">
            <Button type="button" onClick={reset}>
              <RotateCcwIcon data-icon="inline-start" aria-hidden="true" />
              <span>Try again</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => window.location.reload()}
            >
              Reload page
            </Button>
          </CardFooter>
        </Card>
      </body>
    </html>
  );
}
