import "server-only";

import { resolveAppLocale, type AppLocale } from "@/i18n/routing";
import { getAppConfig } from "@/lib/shared/app-config";
import {
  renderEmailLayout,
  sendTransactionalEmail,
  type TransactionalEmailResult,
} from "./transport.server";

interface WelcomeCopy {
  fallbackRecipient: string;
  subject: string;
  heading: string;
  greeting: (name: string) => string;
  body: string;
  ctaLabel: string;
  footer: string;
}

function buildWelcomeCopy(appName: string): Record<AppLocale, WelcomeCopy> {
  return {
    en: {
      fallbackRecipient: "there",
      subject: `Welcome to ${appName}`,
      heading: `Your ${appName} workspace is ready`,
      greeting: (name) => `Hi ${name},`,
      body: "Your account is verified and ready to use. Open your dashboard to explore your workspace, manage preferences, and start building.",
      ctaLabel: "Open dashboard",
      footer: `You are receiving this email because you created a ${appName} account.`,
    },
    "pt-BR": {
      fallbackRecipient: "por aí",
      subject: `Boas-vindas ao ${appName}`,
      heading: `Seu espaço no ${appName} está pronto`,
      greeting: (name) => `Olá, ${name},`,
      body: "Sua conta foi verificada e está pronta para uso. Acesse seu painel para explorar seu espaço de trabalho, ajustar preferências e começar.",
      ctaLabel: "Abrir painel",
      footer: `Você recebeu este e-mail porque criou uma conta no ${appName}.`,
    },
  };
}

function resolveDashboardUrl(locale: AppLocale): string {
  const baseUrl =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "http://localhost:3000";

  return `${baseUrl.replace(/\/+$/, "")}/${locale}/dashboard`;
}

/**
 * Renders localized HTML and plain-text welcome email content.
 */
export function buildWelcomeEmail(params: {
  name: string;
  locale: string;
  dashboardUrl?: string;
}): { subject: string; html: string; text: string } {
  const resolvedLocale = resolveAppLocale(params.locale);
  const copy = buildWelcomeCopy(getAppConfig().name)[resolvedLocale];
  const displayName = params.name.trim() || copy.fallbackRecipient;
  const dashboardUrl =
    params.dashboardUrl ?? resolveDashboardUrl(resolvedLocale);

  const { html, text } = renderEmailLayout({
    heading: copy.heading,
    greeting: copy.greeting(displayName),
    body: copy.body,
    ctaLabel: copy.ctaLabel,
    ctaUrl: dashboardUrl,
    footer: copy.footer,
  });

  return {
    subject: copy.subject,
    html,
    text,
  };
}

/**
 * Sends a localized onboarding welcome email to a newly verified user.
 */
export async function sendWelcomeEmail(params: {
  to: string;
  name: string;
  locale: string;
}): Promise<TransactionalEmailResult> {
  const resolvedLocale = resolveAppLocale(params.locale);
  const { subject, html, text } = buildWelcomeEmail({
    name: params.name,
    locale: resolvedLocale,
  });

  return sendTransactionalEmail({
    tag: "welcome",
    to: params.to,
    locale: resolvedLocale,
    subject,
    html,
    text,
  });
}
