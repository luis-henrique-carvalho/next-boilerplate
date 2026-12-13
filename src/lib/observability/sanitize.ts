const SENSITIVE_HEADER_KEYS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "stripe-signature",
  "x-api-key",
]);

const POSTGRES_CREDENTIALS_PATTERN = /(postgres(?:ql)?:\/\/)[^\s]+@/gi;
const BEARER_TOKEN_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const SENSITIVE_QUERY_PARAM_PATTERN =
  /([?&](?:token|key|secret|password|passwd|code|api_key|apiKey|access_token|accessToken|refresh_token|refreshToken|session_id|signature)=)[^&\s#]+/gi;

/**
 * Removes sensitive authentication and signature headers from a header map.
 * Safe for both Node.js and Edge runtimes.
 */
export function sanitizeHeaders(
  headers: Record<string, string | string[] | undefined> | undefined,
): Record<string, string | string[] | undefined> {
  if (!headers) {
    return {};
  }

  const safe: Record<string, string | string[] | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
      safe[key] = value;
    }
  }
  return safe;
}

/**
 * Scrubs PostgreSQL credentials, Bearer tokens, and sensitive query parameters from text.
 * Safe for both Node.js and Edge runtimes.
 */
export function sanitizeSensitiveText(text: string): string {
  return text
    .replace(POSTGRES_CREDENTIALS_PATTERN, "$1[REDACTED]@")
    .replace(BEARER_TOKEN_PATTERN, "Bearer [REDACTED]")
    .replace(SENSITIVE_QUERY_PARAM_PATTERN, "$1[REDACTED]");
}
