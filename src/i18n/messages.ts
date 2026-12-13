import type common from "../../messages/en/common.json";
import type landing from "../../messages/en/landing.json";
import type auth from "../../messages/en/auth.json";
import type billing from "../../messages/en/billing.json";
import type dashboard from "../../messages/en/dashboard.json";
import type errors from "../../messages/en/errors.json";
import type legal from "../../messages/en/legal.json";
import type profile from "../../messages/en/profile.json";
import type { AppLocale } from "./routing";

/**
 * One file per namespace under `messages/<locale>/<namespace>.json`.
 * To add a feature catalog: create the file in every locale folder and register it here.
 */
export const MESSAGE_NAMESPACES = {
  Common: "common",
  Landing: "landing",
  Auth: "auth",
  Billing: "billing",
  Dashboard: "dashboard",
  Errors: "errors",
  Legal: "legal",
  Profile: "profile",
} as const;

export type MessageNamespace = keyof typeof MESSAGE_NAMESPACES;

export interface Messages {
  Common: typeof common;
  Landing: typeof landing;
  Auth: typeof auth;
  Billing: typeof billing;
  Dashboard: typeof dashboard;
  Errors: typeof errors;
  Legal: typeof legal;
  Profile: typeof profile;
}

async function loadNamespace(locale: AppLocale, namespace: MessageNamespace) {
  const file = MESSAGE_NAMESPACES[namespace];
  return (await import(`../../messages/${locale}/${file}.json`)).default;
}

/**
 * Loads and merges every namespace catalog for the given locale.
 */
export async function loadMessages(locale: AppLocale): Promise<Messages> {
  const names = Object.keys(MESSAGE_NAMESPACES) as MessageNamespace[];
  const entries = await Promise.all(
    names.map(async (name) => [name, await loadNamespace(locale, name)]),
  );
  return Object.fromEntries(entries) as Messages;
}

/**
 * Picks only the given namespaces, used to limit what is sent to the client.
 */
export function pickMessages<K extends MessageNamespace>(
  messages: Messages,
  namespaces: readonly K[],
): Pick<Messages, K> {
  return Object.fromEntries(
    namespaces.map((name) => [name, messages[name]]),
  ) as Pick<Messages, K>;
}
