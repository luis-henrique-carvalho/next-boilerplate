import "server-only";

import type { AppLocale } from "@/i18n/routing";
import { logger, maskEmail } from "@/lib/observability/logger.server";
import { getAppConfig } from "@/lib/shared/app-config";
import { resend } from "./resend";

export interface TransactionalEmailPayload {
  tag: string;
  to: string;
  locale: AppLocale;
  subject: string;
  html: string;
  text: string;
}

export type TransactionalEmailResult =
  | { delivered: true; mode: "resend"; id: string | null }
  | { delivered: false; mode: "console" };

/**
 * Resolves the configured `RESEND_FROM_EMAIL` sender or falls back to the default boilerplate sender.
 */
export function getEmailSender(): string {
  return (
    process.env.RESEND_FROM_EMAIL?.trim() || getAppConfig().defaultFromEmail
  );
}

/**
 * Returns `true` when `RESEND_API_KEY` is configured with a non-placeholder value.
 */
export function isLiveEmailEnabled(): boolean {
  const key = process.env.RESEND_API_KEY?.trim();
  return Boolean(
    key && key !== "re_your_api_key_here" && key !== "re_placeholder",
  );
}

/**
 * Escapes HTML special characters for safe interpolation inside transactional email markup.
 */
export function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function assertHttpUrl(rawUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid transactional email CTA URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Unsupported transactional email CTA URL protocol: ${parsed.protocol}`,
    );
  }
}

/**
 * Wraps email body sections in the shared clean HTML and plain-text boilerplate layout.
 */
export function renderEmailLayout(params: {
  heading: string;
  greeting: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  fallbackLabel?: string;
  footer: string;
}): { html: string; text: string } {
  assertHttpUrl(params.ctaUrl);
  const safeUrl = escapeEmailHtml(params.ctaUrl);

  const html = [
    `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #18181b;">`,
    `  <h1 style="font-size: 20px; margin: 0 0 16px;">${escapeEmailHtml(params.heading)}</h1>`,
    `  <p style="margin: 0 0 12px;">${escapeEmailHtml(params.greeting)}</p>`,
    `  <p style="margin: 0 0 24px; line-height: 1.5;">${escapeEmailHtml(params.body)}</p>`,
    `  <p style="margin: 0 0 24px;">`,
    `    <a href="${safeUrl}" style="display: inline-block; padding: 10px 18px; background: #18181b; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 500;">${escapeEmailHtml(params.ctaLabel)}</a>`,
    `  </p>`,
    ...(params.fallbackLabel
      ? [
          `  <p style="margin: 0 0 8px; font-size: 13px; color: #52525b;">${escapeEmailHtml(params.fallbackLabel)}</p>`,
          `  <p style="margin: 0 0 24px; font-size: 13px; word-break: break-all; color: #27272a;">${safeUrl}</p>`,
        ]
      : []),
    `  <hr style="border: 0; border-top: 1px solid #e4e4e7; margin: 24px 0;" />`,
    `  <p style="margin: 0; font-size: 12px; color: #71717a;">${escapeEmailHtml(params.footer)}</p>`,
    `</div>`,
  ].join("\n");

  const text = [
    params.heading,
    "",
    params.greeting,
    "",
    params.body,
    "",
    `${params.ctaLabel}: ${params.ctaUrl}`,
    "",
    params.footer,
  ].join("\n");

  return { html, text };
}

/**
 * Sends a transactional email via Resend or logs safely via structured logger in non-production when unconfigured.
 */
export async function sendTransactionalEmail(
  payload: TransactionalEmailPayload,
): Promise<TransactionalEmailResult> {
  const maskedTo = maskEmail(payload.to);

  if (!isLiveEmailEnabled()) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY must be configured in production");
    }

    logger.info(
      {
        source: "transactional-email",
        tag: payload.tag,
        to: maskedTo,
        locale: payload.locale,
        subject: payload.subject,
      },
      "Transactional email preview (Resend not configured)",
    );
    return { delivered: false, mode: "console" };
  }

  const { data, error } = await resend.emails.send({
    from: getEmailSender(),
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });

  if (error) {
    logger.error(
      {
        source: "transactional-email",
        tag: payload.tag,
        to: maskedTo,
        locale: payload.locale,
        errorName: error.name,
        errorMessage: error.message,
      },
      "Failed to send transactional email via Resend",
    );
    throw new Error(`Failed to send ${payload.tag} email: ${error.message}`);
  }

  logger.info(
    {
      source: "transactional-email",
      tag: payload.tag,
      to: maskedTo,
      locale: payload.locale,
      emailId: data?.id ?? null,
    },
    "Sent transactional email via Resend",
  );

  return {
    delivered: true,
    mode: "resend",
    id: data?.id ?? null,
  };
}
