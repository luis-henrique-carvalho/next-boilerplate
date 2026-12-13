"use client";

import { LocalizedErrorFallback } from "@/components/shared/localized-error-fallback";

/**
 * Localized workspace error boundary rendered inside the authenticated (app) layout.
 */
export default function AppGroupError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <LocalizedErrorFallback error={error} reset={reset} scope="app" />;
}
