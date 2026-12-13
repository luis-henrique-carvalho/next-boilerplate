import "server-only";

import { createTranslator } from "next-intl";
import { loadMessages } from "@/i18n/messages";
import { type AppLocale, isAppLocale, routing } from "@/i18n/routing";
import {
  getEmailSender,
  isLiveEmailEnabled,
  renderEmailLayout,
} from "@/lib/email/transport.server";
import { logger, maskEmail } from "@/lib/observability/logger.server";
import { resend } from "@/lib/email/resend";
import { getAppConfig } from "@/lib/shared/app-config";

type AuthEmailKind = "verification" | "passwordReset";

interface AuthEmailRecipient {
  name: string;
  email: string;
}

export interface SendAuthEmailParams {
  user: AuthEmailRecipient;
  url: string;
  request?: Request;
}

function matchSupportedLocale(candidate: string): AppLocale | null {
  const trimmed = candidate.trim();
  if (!trimmed) {
    return null;
  }

  if (isAppLocale(trimmed)) {
    return trimmed;
  }

  const lower = trimmed.toLowerCase();
  const exactInsensitive = routing.locales.find(
    (locale) => locale.toLowerCase() === lower,
  );
  if (exactInsensitive) {
    return exactInsensitive;
  }

  const primary = lower.split("-")[0];
  if (!primary) {
    return null;
  }

  return (
    routing.locales.find((locale) => {
      const localeLower = locale.toLowerCase();
      return localeLower === primary || localeLower.startsWith(`${primary}-`);
    }) ?? null
  );
}

function extractLocaleFromReferer(referer: string | null): AppLocale | null {
  if (!referer) {
    return null;
  }

  try {
    const { pathname } = new URL(referer);
    const firstSegment = pathname.split("/")[1];
    return firstSegment && isAppLocale(firstSegment) ? firstSegment : null;
  } catch {
    return null;
  }
}

function extractLocaleFromCookie(
  cookieHeader: string | null,
): AppLocale | null {
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rawValueParts] = part.trim().split("=");
    if (rawName !== "NEXT_LOCALE") {
      continue;
    }

    const decoded = decodeURIComponent(rawValueParts.join("="));
    if (isAppLocale(decoded)) {
      return decoded;
    }
  }

  return null;
}

function extractLocaleFromAcceptLanguage(
  header: string | null,
): AppLocale | null {
  if (!header) {
    return null;
  }

  const candidates = header
    .split(",")
    .map((entry) => {
      const [tag, ...params] = entry.trim().split(";");
      const qParam = params.find((param) => param.trim().startsWith("q="));
      const qValue = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1;
      return {
        tag: tag ?? "",
        q: Number.isFinite(qValue) ? qValue : 0,
      };
    })
    .sort((a, b) => b.q - a.q);

  for (const candidate of candidates) {
    const matched = matchSupportedLocale(candidate.tag);
    if (matched) {
      return matched;
    }
  }

  return null;
}

/**
 * Resolves the active application locale from request referer, `NEXT_LOCALE` cookie, or `Accept-Language`.
 */
export function resolveLocaleFromRequest(request?: Request): AppLocale {
  if (!request) {
    return routing.defaultLocale;
  }

  return (
    extractLocaleFromReferer(request.headers.get("referer")) ??
    extractLocaleFromCookie(request.headers.get("cookie")) ??
    extractLocaleFromAcceptLanguage(request.headers.get("accept-language")) ??
    routing.defaultLocale
  );
}

async function buildEmailContent(
  kind: AuthEmailKind,
  locale: AppLocale,
  recipientName: string,
  url: string,
) {
  const messages = await loadMessages(locale);
  const t = createTranslator({
    locale,
    messages,
    namespace: "Auth.emails",
  });

  const appName = getAppConfig().name;
  const displayName = recipientName.trim() || t("fallbackRecipient");
  const subject = t(`${kind}.subject`, { appName });
  const { html, text } = renderEmailLayout({
    heading: t(`${kind}.heading`),
    greeting: t(`${kind}.greeting`, { name: displayName }),
    body: t(`${kind}.body`, { appName }),
    ctaLabel: t(`${kind}.ctaLabel`),
    ctaUrl: url,
    fallbackLabel: t(`${kind}.fallbackLabel`),
    footer: t(`${kind}.footer`, { appName }),
  });

  return { subject, html, text };
}

function isLocalhostUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return (
      hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
    );
  } catch {
    return false;
  }
}

async function deliverAuthEmail(
  kind: AuthEmailKind,
  { user, url, request }: SendAuthEmailParams,
): Promise<void> {
  const locale = resolveLocaleFromRequest(request);
  const { subject, html, text } = await buildEmailContent(
    kind,
    locale,
    user.name,
    url,
  );

  const maskedTo = maskEmail(user.email);

  if (!isLiveEmailEnabled()) {
    const isProduction = process.env.NODE_ENV === "production";
    if (isProduction && !isLocalhostUrl(url)) {
      throw new Error("RESEND_API_KEY must be configured in production");
    }

    const allowPreviewUrl =
      process.env.NODE_ENV === "development" ||
      (process.env.NODE_ENV === "test" && isLocalhostUrl(url));

    logger.info(
      {
        source: "auth-email",
        type: kind,
        to: maskedTo,
        locale,
        subject,
        ...(allowPreviewUrl ? { previewUrl: url } : {}),
      },
      allowPreviewUrl
        ? "Auth email preview (Resend not configured)"
        : "Auth email fallback logged (previewUrl suppressed)",
    );
    return;
  }

  const from = getEmailSender();
  const { data, error } = await resend.emails.send({
    from,
    to: user.email,
    subject,
    html,
    text,
  });

  if (error) {
    logger.error(
      {
        source: "auth-email",
        type: kind,
        to: maskedTo,
        locale,
        errorName: error.name,
        errorMessage: error.message,
      },
      "Failed to send auth email via Resend",
    );
    throw new Error(`Failed to send ${kind} email: ${error.message}`);
  }

  logger.info(
    {
      source: "auth-email",
      type: kind,
      to: maskedTo,
      locale,
      emailId: data?.id ?? null,
    },
    "Sent auth email via Resend",
  );
}

/**
 * Sends a localized email verification link via Resend (or logs in non-production without a live key).
 */
export async function sendVerificationEmailMessage(
  params: SendAuthEmailParams,
): Promise<void> {
  await deliverAuthEmail("verification", params);
}

/**
 * Sends a localized password reset link via Resend (or logs in non-production without a live key).
 */
export async function sendPasswordResetEmailMessage(
  params: SendAuthEmailParams,
): Promise<void> {
  await deliverAuthEmail("passwordReset", params);
}
