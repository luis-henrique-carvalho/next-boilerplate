export const DEFAULT_APP_NAME = "Next-Boilerplate";

const DEFAULT_APP_SLUG = "next-boilerplate";

export interface AppConfig {
  name: string;
  slug: string;
  dbName: string;
  serviceName: string;
  defaultFromEmail: string;
  legalEmail: string;
  privacyEmail: string;
}

/**
 * Converts a display app name into a URL-, package-, and service-safe kebab-case slug.
 */
export function toAppSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || DEFAULT_APP_SLUG;
}

/**
 * Converts a display app name into a PostgreSQL-safe snake_case identifier.
 */
export function toDbName(name: string): string {
  return toAppSlug(name).replace(/-/g, "_");
}

/**
 * Resolves client- and server-safe application branding configuration from `NEXT_PUBLIC_APP_NAME`
 * and optional `OTEL_SERVICE_NAME` overrides.
 */
export function getAppConfig(
  env?: Record<string, string | undefined>,
): AppConfig {
  // Access process.env.NEXT_PUBLIC_APP_NAME directly when env is omitted so Next.js inlines it in client bundles.
  const rawName = env
    ? env.NEXT_PUBLIC_APP_NAME
    : process.env.NEXT_PUBLIC_APP_NAME;
  const name = rawName?.trim() || DEFAULT_APP_NAME;
  const slug = toAppSlug(name);
  const dbName = toDbName(name);
  const rawServiceName = env
    ? env.OTEL_SERVICE_NAME
    : typeof process !== "undefined"
      ? process.env.OTEL_SERVICE_NAME
      : undefined;
  const serviceName = rawServiceName?.trim() || slug;

  return {
    name,
    slug,
    dbName,
    serviceName,
    defaultFromEmail: `${name} <onboarding@resend.dev>`,
    legalEmail: `legal@${slug}.example`,
    privacyEmail: `privacy@${slug}.example`,
  };
}
