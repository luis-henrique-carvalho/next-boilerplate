import "server-only";

import { cache } from "react";
import { getConfiguredTrialDays } from "@/features/billing/billing.plans";
import {
  createDefaultFreeEntitlement,
  type EntitlementDTO,
} from "@/features/billing/billing.schemas";
import { getEntitlementForUser } from "@/features/billing/server/billing.server";
import { getCurrentSession } from "@/lib/auth/session.server";

/**
 * Cached per-request DAL query returning the current authenticated User's Subscription entitlement.
 * Falls back to a safe Free-tier DTO when unauthenticated.
 */
export const getUserEntitlement = cache(
  async (userId?: string): Promise<EntitlementDTO> => {
    const resolvedUserId = userId ?? (await getCurrentSession())?.user.id;
    if (!resolvedUserId) {
      return createDefaultFreeEntitlement(
        getConfiguredTrialDays(),
        false,
        false,
      );
    }

    return getEntitlementForUser(resolvedUserId);
  },
);

/**
 * Convenience DAL helper returning true when the User has an active or trialing Pro Subscription.
 */
export async function hasActiveProSubscription(
  userId?: string,
): Promise<boolean> {
  const entitlement = await getUserEntitlement(userId);
  return entitlement.isPro;
}

/**
 * Convenience DAL helper returning true when the User is eligible for a Free Trial.
 */
export async function isUserTrialEligible(userId?: string): Promise<boolean> {
  const entitlement = await getUserEntitlement(userId);
  return entitlement.trialEligible;
}
