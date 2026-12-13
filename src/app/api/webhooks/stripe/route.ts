import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { syncStripeWebhookEvent } from "@/features/billing/server/billing.server";
import { withObservability } from "@/lib/observability/api-route.server";
import { logger } from "@/lib/observability/logger.server";
import { stripe } from "@/lib/billing/stripe";

async function handleStripeWebhookPost(req: Request): Promise<Response> {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    logger.error("Stripe webhook secret is not configured");
    return NextResponse.json(
      { error: "Webhook Error: STRIPE_WEBHOOK_SECRET is not configured" },
      { status: 400 },
    );
  }

  const body = await req.text();
  const sig = req.headers.get("stripe-signature") ?? "";

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err: unknown) {
    logger.warn({ err }, "Stripe webhook signature verification failed");
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: `Webhook Error: ${message}` },
      { status: 400 },
    );
  }

  const result = await syncStripeWebhookEvent(event);
  const duplicate = Boolean(result.duplicate);

  logger.info(
    {
      stripeEventId: event.id,
      stripeEventType: event.type,
      processed: Boolean(result.processed),
      duplicate,
    },
    "Stripe webhook event handled",
  );

  return NextResponse.json({
    received: true,
    duplicate,
  });
}

export const POST = withObservability(handleStripeWebhookPost, {
  route: "/api/webhooks/stripe",
  source: "stripe-webhook",
});
