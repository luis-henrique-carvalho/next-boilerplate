import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { syncStripeWebhookEvent } from "@/features/billing/server/billing.server";
import { stripe } from "@/lib/stripe";

export async function POST(req: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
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
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: `Webhook Error: ${message}` },
      { status: 400 },
    );
  }

  const result = await syncStripeWebhookEvent(event);

  return NextResponse.json({
    received: true,
    duplicate: Boolean(result.duplicate),
  });
}
