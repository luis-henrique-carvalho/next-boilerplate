"use server";

import { getLocale } from "next-intl/server";
import {
  checkoutInputSchema,
  type CheckoutInput,
} from "@/features/billing/billing.schemas";
import {
  BillingError,
  createCheckoutSessionForUser,
  createPortalSessionForUser,
  type BillingErrorCode,
} from "@/features/billing/server/billing.server";
import { resolveAppLocale } from "@/i18n/routing";
import { runServerActionWithCorrelation } from "@/lib/observability/context.server";
import { reportServerError } from "@/lib/observability/error-reporter.server";
import { getCurrentSession } from "@/lib/auth/session.server";

export type BillingActionErrorCode =
  "UNAUTHORIZED" | "INVALID_INPUT" | "GENERIC" | BillingErrorCode;

export type BillingRedirectResult =
  { ok: true; url: string } | { ok: false; errorCode: BillingActionErrorCode };

/**
 * Initiates a Stripe Checkout session for the authenticated User on a server-resolved Pro Plan interval.
 */
export async function createCheckoutAction(
  input: CheckoutInput,
): Promise<BillingRedirectResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, errorCode: "UNAUTHORIZED" };
  }

  const parsed = checkoutInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errorCode: "INVALID_INPUT" };
  }

  return runServerActionWithCorrelation(
    session.user.id,
    "billing-action",
    async () => {
      const locale = resolveAppLocale(await getLocale());

      try {
        const result = await createCheckoutSessionForUser({
          userId: session.user.id,
          email: session.user.email,
          name: session.user.name,
          locale,
          interval: parsed.data.interval,
        });
        return { ok: true, url: result.url };
      } catch (error) {
        if (error instanceof BillingError) {
          return { ok: false, errorCode: error.code };
        }
        await reportServerError(error, {
          source: "billing-action",
          userId: session.user.id,
          tags: {
            action: "createCheckoutAction",
            interval: parsed.data.interval,
          },
          extra: {
            interval: parsed.data.interval,
          },
        });
        return { ok: false, errorCode: "GENERIC" };
      }
    },
  );
}

/**
 * Opens a Stripe Customer Portal session for the authenticated User.
 */
export async function openBillingPortalAction(): Promise<BillingRedirectResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, errorCode: "UNAUTHORIZED" };
  }

  return runServerActionWithCorrelation(
    session.user.id,
    "billing-action",
    async () => {
      const locale = resolveAppLocale(await getLocale());

      try {
        const result = await createPortalSessionForUser({
          userId: session.user.id,
          locale,
        });
        return { ok: true, url: result.url };
      } catch (error) {
        if (error instanceof BillingError) {
          return { ok: false, errorCode: error.code };
        }
        await reportServerError(error, {
          source: "billing-action",
          userId: session.user.id,
          tags: {
            action: "openBillingPortalAction",
          },
        });
        return { ok: false, errorCode: "GENERIC" };
      }
    },
  );
}
