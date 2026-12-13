"use client";

import { LocalizedErrorFallback } from "@/components/shared/localized-error-fallback";

/**
 * Localized runtime error boundary rendered inside the [locale] layout.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <LocalizedErrorFallback error={error} reset={reset} scope="runtime" />;
}
