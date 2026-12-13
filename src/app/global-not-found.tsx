import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAppConfig } from "@/lib/shared/app-config";

export const metadata: Metadata = {
  title: `404 — ${getAppConfig().name}`,
  description: "The requested page could not be found.",
};

/**
 * Global fallback 404 document rendered when no locale or route segment matches.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-12 font-sans text-foreground antialiased">
        <Card className="w-full max-w-md">
          <CardHeader>
            <Badge variant="outline">404</Badge>
            <CardTitle className="pt-2 text-xl">Page not found</CardTitle>
            <CardDescription>
              The page you are looking for does not exist or has moved.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button render={<Link href="/en" />} nativeButton={false}>
              Return home
            </Button>
          </CardFooter>
        </Card>
      </body>
    </html>
  );
}
