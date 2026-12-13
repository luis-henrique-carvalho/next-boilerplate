import { z } from "zod";
import { sanitizeSensitiveText } from "./sanitize";

export const CLIENT_ERROR_LIMITS = {
  maxNameLength: 120,
  maxMessageLength: 500,
  maxStackLength: 2000,
  maxDigestLength: 128,
  maxRouteLength: 300,
  maxBreadcrumbs: 10,
  maxPayloadBytes: 16_384,
} as const;

export const CLIENT_ERROR_SCOPES = [
  "runtime",
  "app",
  "global",
  "window",
  "unhandledrejection",
] as const;

export const clientErrorScopeSchema = z.enum(CLIENT_ERROR_SCOPES);

export type ClientErrorScope = z.infer<typeof clientErrorScopeSchema>;

export const navigationTypeSchema = z.enum(["push", "replace", "traverse"]);

export type ClientNavigationType = z.infer<typeof navigationTypeSchema>;

export const clientErrorBreadcrumbSchema = z
  .object({
    type: z.enum(["navigation", "action"]),
    route: z.string().trim().min(1).max(CLIENT_ERROR_LIMITS.maxRouteLength),
    navigationType: navigationTypeSchema.optional(),
    timestamp: z.number().int().nonnegative(),
  })
  .strict();

export type ClientErrorBreadcrumb = z.infer<typeof clientErrorBreadcrumbSchema>;

export const clientErrorReportSchema = z
  .object({
    name: z.string().trim().min(1).max(CLIENT_ERROR_LIMITS.maxNameLength),
    message: z.string().trim().min(1).max(CLIENT_ERROR_LIMITS.maxMessageLength),
    stack: z.string().max(CLIENT_ERROR_LIMITS.maxStackLength).optional(),
    digest: z
      .string()
      .trim()
      .min(1)
      .max(CLIENT_ERROR_LIMITS.maxDigestLength)
      .optional(),
    route: z
      .string()
      .trim()
      .min(1)
      .max(CLIENT_ERROR_LIMITS.maxRouteLength)
      .optional(),
    scope: clientErrorScopeSchema,
    timestamp: z.number().int().nonnegative().optional(),
    breadcrumbs: z
      .array(clientErrorBreadcrumbSchema)
      .max(CLIENT_ERROR_LIMITS.maxBreadcrumbs)
      .optional(),
  })
  .strict();

export type ClientErrorReport = z.infer<typeof clientErrorReportSchema>;

/**
 * Strips origins, query parameters, and hash fragments from a URL/path and enforces route length limits.
 */
export function sanitizeRoute(rawRoute: string | undefined): string {
  const trimmed = rawRoute?.trim() ?? "";
  if (!trimmed) {
    return "/";
  }

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      pathname = "/";
    }
  }

  const withoutHash = pathname.split("#", 1)[0] ?? "";
  const withoutQuery = withoutHash.split("?", 1)[0] ?? "";
  const normalized = withoutQuery.trim() || "/";
  return normalized.slice(0, CLIENT_ERROR_LIMITS.maxRouteLength);
}

/**
 * Redacts credentials, Bearer tokens, and sensitive query parameters before truncating client error text.
 */
export function sanitizeClientErrorText(
  rawText: string,
  maxLength: number,
): string {
  const redacted = sanitizeSensitiveText(rawText);
  if (redacted.length <= maxLength) {
    return redacted;
  }
  return redacted.slice(0, maxLength);
}
