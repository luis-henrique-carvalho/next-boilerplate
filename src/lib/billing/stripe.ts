import Stripe from "stripe";

const apiKey =
  process.env.STRIPE_SECRET_KEY?.trim() || "sk_test_placeholder_not_configured";

export const stripe = new Stripe(apiKey, {
  typescript: true,
});
