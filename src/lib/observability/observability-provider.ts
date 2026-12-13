export type ObservabilityProvider = "none" | "otel" | "sentry";

/** Resolves a provider from the environment, defaulting to "none". */
export function parseObservabilityProvider(
  raw: string | undefined,
): ObservabilityProvider {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "otel" || normalized === "sentry") {
    return normalized;
  }
  return "none";
}
