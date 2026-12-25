import Stripe from "stripe";

export function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY;

  if (!secretKey) {
    throw new Error("Missing STRIPE_SECRET_KEY in .env.local");
  }

  return new Stripe(secretKey);
}

export function getAppUrl() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export function getHoldMinutes() {
  const raw = process.env.HOLD_MINUTES;
  const parsed = raw ? Number(raw) : 30;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

export const JACKET_PRICE_CENTS = 5000;
