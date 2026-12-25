export type JacketStatus = "available" | "held" | "sold";
export type WaitlistStatus = "waiting" | "offered" | "paid" | "expired";
export type OfferStatus = "active" | "paid" | "expired" | "refunded";

export type Jacket = {
  id: number;
  status: JacketStatus;
  held_by: string | null;
  sold_to: string | null;
};

export type WaitlistPerson = {
  id: string;
  position: number;
  name: string;
  email: string;
  status: WaitlistStatus;
};

export type Offer = {
  id: string;
  jacket_id: number;
  waitlist_id: string;
  token: string;
  expires_at: string;
  status: OfferStatus;
  stripe_checkout_session_id: string | null;
  stripe_checkout_url: string | null;
  stripe_payment_intent_id: string | null;
  created_at: string;
};

export type FulfillResult =
  | "sold"
  | "already_paid"
  | "already_refunded"
  | "refund_required"
  | "missing_offer";
