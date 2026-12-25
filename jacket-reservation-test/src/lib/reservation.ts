import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  getAppUrl,
  getHoldMinutes,
  getStripe,
  JACKET_PRICE_CENTS,
} from "@/lib/stripe/client";
import type {
  FulfillResult,
  Jacket,
  Offer,
  WaitlistPerson,
} from "@/types/reservation";

export async function getDashboardState() {
  const supabase = getSupabaseAdmin();

  const [jacketsResult, waitlistResult, offersResult] = await Promise.all([
    supabase.from("jackets").select("*").order("id"),
    supabase.from("waitlist").select("*").order("position"),
    supabase.from("offers").select("*").order("created_at", { ascending: false }),
  ]);

  if (jacketsResult.error) throw new Error(jacketsResult.error.message);
  if (waitlistResult.error) throw new Error(waitlistResult.error.message);
  if (offersResult.error) throw new Error(offersResult.error.message);

  return {
    jackets: (jacketsResult.data ?? []) as Jacket[],
    waitlist: (waitlistResult.data ?? []) as WaitlistPerson[],
    offers: (offersResult.data ?? []) as Offer[],
  };
}

export async function syncOfferPaymentFromStripe(token: string) {
  if (!process.env.STRIPE_SECRET_KEY) return;

  const found = await getOfferByToken(token);
  if (!found?.offer.stripe_checkout_session_id) return;
  if (found.offer.status === "paid" || found.offer.status === "refunded") return;

  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(
    found.offer.stripe_checkout_session_id,
  );

  if (session.status === "complete" || session.payment_status === "paid") {
    const paymentIntent =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id ?? null;

    await fulfillCheckoutSession(
      session.id,
      paymentIntent,
      found.offer.id,
    );
  }
}

export async function getOfferByToken(token: string) {
  const supabase = getSupabaseAdmin();
  const { data: offer, error } = await supabase
    .from("offers")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (error) throw error;
  if (!offer) return null;

  const { data: person, error: personError } = await supabase
    .from("waitlist")
    .select("*")
    .eq("id", offer.waitlist_id)
    .single();

  if (personError) throw personError;

  return {
    offer: offer as Offer,
    person: person as WaitlistPerson,
  };
}

export async function releaseJackets() {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("release_jackets", {
    p_hold_minutes: getHoldMinutes(),
  });

  if (error) throw error;
  return (data ?? []) as Offer[];
}

export async function resetDemo() {
  const supabase = getSupabaseAdmin();

  // Use filtered writes instead of the SQL function. Supabase blocks DELETE
  // and UPDATE statements that have no WHERE clause, which made Reset demo fail.
  const offersDelete = await supabase
    .from("offers")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");
  if (offersDelete.error) throw new Error(offersDelete.error.message);

  const eventsDelete = await supabase
    .from("stripe_events")
    .delete()
    .neq("event_id", "");
  if (eventsDelete.error) throw new Error(eventsDelete.error.message);

  const jacketsUpdate = await supabase
    .from("jackets")
    .update({ status: "available", held_by: null, sold_to: null })
    .gte("id", 1);
  if (jacketsUpdate.error) throw new Error(jacketsUpdate.error.message);

  const waitlistUpdate = await supabase
    .from("waitlist")
    .update({ status: "waiting" })
    .gte("position", 1);
  if (waitlistUpdate.error) throw new Error(waitlistUpdate.error.message);
}

export async function createCheckoutForToken(token: string) {
  const found = await getOfferByToken(token);
  if (!found) {
    return { error: "This payment link is not valid.", status: 404 as const };
  }

  const { offer, person } = found;

  if (offer.status === "paid") {
    return { error: "This jacket is already paid.", status: 409 as const };
  }

  if (offer.status !== "active") {
    return {
      error: "This hold is no longer active.",
      status: 409 as const,
    };
  }

  if (new Date(offer.expires_at).getTime() <= Date.now()) {
    await expireUnpaidHolds();
    return {
      error: "This hold expired. The jacket moved to the next person in line.",
      status: 409 as const,
    };
  }

  if (offer.stripe_checkout_url && offer.stripe_checkout_session_id) {
    const stripe = getStripe();
    const existing = await stripe.checkout.sessions.retrieve(
      offer.stripe_checkout_session_id,
    );

    if (existing.status === "open" && existing.url) {
      return { url: existing.url, status: 200 as const };
    }

    if (existing.status === "complete") {
      return { error: "This jacket is already paid.", status: 409 as const };
    }
  }

  const stripe = getStripe();
  const appUrl = getAppUrl();

  // Stripe requires Checkout Sessions to last at least 30 minutes.
  // Our 30-minute hold is enforced in the database and webhook, even if
  // the Stripe page itself stays open a little longer.
  const stripeExpiresAt = Math.floor(Date.now() / 1000) + 30 * 60;

  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      customer_email: person.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: JACKET_PRICE_CENTS,
            product_data: {
              name: `Returned jacket #${offer.jacket_id}`,
              description: `Reserved for ${person.name}. Hold expires in 30 minutes.`,
            },
          },
        },
      ],
      success_url: `${appUrl}/pay/${token}?returned=1`,
      cancel_url: `${appUrl}/pay/${token}`,
      expires_at: stripeExpiresAt,
      metadata: {
        offer_id: offer.id,
        token,
        jacket_id: String(offer.jacket_id),
      },
    },
    { idempotencyKey: `offer-checkout-${offer.id}` },
  );

  if (!session.url) {
    return { error: "Stripe did not return a checkout URL.", status: 500 as const };
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.rpc("attach_checkout_session", {
    p_offer_id: offer.id,
    p_session_id: session.id,
    p_checkout_url: session.url,
  });

  if (error) throw error;

  return { url: session.url, status: 200 as const };
}

export async function expireUnpaidHolds(force = false) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("offers")
    .select("*")
    .eq("status", "active");

  if (error) throw error;

  const now = Date.now();
  const candidates = ((data ?? []) as Offer[]).filter((offer) => {
    if (force) return true;
    return new Date(offer.expires_at).getTime() <= now;
  });

  const reoffered: Offer[] = [];

  for (const offer of candidates) {
    const next = await expireOneOffer(offer);
    if (next) reoffered.push(next);
  }

  return reoffered;
}

async function expireOneOffer(offer: Offer) {
  const stripeReady = Boolean(process.env.STRIPE_SECRET_KEY);

  if (stripeReady && offer.stripe_checkout_session_id) {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(
      offer.stripe_checkout_session_id,
    );

    if (session.status === "complete" || session.payment_status === "paid") {
      await fulfillCheckoutSession(session.id, paymentIntentId(session.payment_intent), offer.id);
      return null;
    }

    if (session.status === "open") {
      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch {
        const latest = await stripe.checkout.sessions.retrieve(session.id);
        if (latest.status === "complete" || latest.payment_status === "paid") {
          await fulfillCheckoutSession(
            latest.id,
            paymentIntentId(latest.payment_intent),
            offer.id,
          );
          return null;
        }
      }
    }
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("expire_offer_and_reoffer", {
    p_offer_id: offer.id,
    p_hold_minutes: getHoldMinutes(),
  });

  if (error) throw error;
  return asOffer(data);
}

export async function fulfillCheckoutSession(
  sessionId: string,
  paymentIntentIdValue: string | null,
  offerIdFromMetadata?: string | null,
) {
  const supabase = getSupabaseAdmin();

  let offerId = offerIdFromMetadata ?? null;
  if (!offerId) {
    const { data, error } = await supabase
      .from("offers")
      .select("id")
      .eq("stripe_checkout_session_id", sessionId)
      .maybeSingle();
    if (error) throw error;
    offerId = data?.id ?? null;
  }

  if (!offerId) {
    return { result: "missing_offer" as FulfillResult };
  }

  const { data, error } = await supabase.rpc("fulfill_paid_offer", {
    p_offer_id: offerId,
    p_session_id: sessionId,
    p_payment_intent_id: paymentIntentIdValue,
  });

  if (error) throw error;

  const payload = data as { result: FulfillResult; offer_id?: string };
  if (payload.result === "refund_required") {
    if (!paymentIntentIdValue) {
      throw new Error("Payment needs a refund, but Stripe did not send a payment intent");
    }
    const stripe = getStripe();
    await stripe.refunds.create(
      { payment_intent: paymentIntentIdValue },
      { idempotencyKey: `refund-offer-${offerId}` },
    );
    const { error: refundError } = await supabase.rpc("mark_offer_refunded", {
      p_offer_id: offerId,
    });
    if (refundError) throw refundError;
    return { result: "refund_required" as FulfillResult };
  }

  return payload;
}

function asOffer(data: unknown): Offer | null {
  if (!data) return null;
  if (Array.isArray(data)) return (data[0] as Offer | undefined) ?? null;
  return data as Offer;
}

export async function claimStripeEvent(eventId: string, eventType: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("claim_stripe_event", {
    p_event_id: eventId,
    p_event_type: eventType,
  });
  if (error) throw error;
  return Boolean(data);
}

function paymentIntentId(
  value: string | { id: string } | null,
): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}
