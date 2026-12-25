import { claimStripeEvent, fulfillCheckoutSession } from "@/lib/reservation";
import { getStripe } from "@/lib/stripe/client";
import type Stripe from "stripe";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret) {
    return Response.json({ error: "Missing Stripe signature" }, { status: 400 });
  }

  const payload = await request.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const paymentIntent =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? null;

      await fulfillCheckoutSession(
        session.id,
        paymentIntent,
        session.metadata?.offer_id,
      );
    }

    // Claim after successful work. Fulfillment is idempotent, so 20 copies of
    // the same event still sell the jacket once. Claiming first would hide a
    // crash and Stripe would never retry.
    const claimed = await claimStripeEvent(event.id, event.type);
    return Response.json({ received: true, duplicate: !claimed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
