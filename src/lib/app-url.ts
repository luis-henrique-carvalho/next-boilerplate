const DEFAULT_APP_URL = "http://localhost:3000";

/**
 * Resolves the canonical public application URL from `NEXT_PUBLIC_APP_URL`,
 * stripping any trailing slash so path concatenation is deterministic.
 */
export function getAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const candidate = raw && raw.length > 0 ? raw : DEFAULT_APP_URL;
  return candidate.replace(/\/+$/, "");
}
