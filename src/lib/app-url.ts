const DEFAULT_APP_URL = "http://localhost:3000";

/**
 * Resolves the canonical public application URL from `NEXT_PUBLIC_APP_URL`,
 * stripping any trailing slash so path concatenation is deterministic.
 */
export function getAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const candidate = raw && raw.length > 0 ? raw : DEFAULT_APP_URL;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return candidate.replace(/\/+$/, "");
    }
  } catch {
    // Fall back to default localhost URL when NEXT_PUBLIC_APP_URL is invalid.
  }
  return DEFAULT_APP_URL;
}
