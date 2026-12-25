# Jacket reservation test

3 jackets come back. 50 people are waiting. The first 3 in line get a private payment link held for 30 minutes. If they do not pay, the jacket goes to the next person.

The shop must never sell more than 3 jackets and never charge anyone twice, even if someone pays as the hold expires or Stripe sends the same webhook 20 times.

## Setup

1. Copy `.env.example` to `.env.local` and fill in Supabase and Stripe test keys.
2. In the Supabase SQL editor, run `supabase/schema.sql`.
3. Install and start the app:

```bash
npm install
npm run dev
```

4. In a second terminal, forward Stripe webhooks:

```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook
```

Copy the printed `whsec_...` value into `STRIPE_WEBHOOK_SECRET`.

5. Open [http://localhost:3000](http://localhost:3000).

## How to use the demo

1. Click **3 jackets returned**. Persons 1, 2, and 3 get private `/pay/...` links.
2. Open a link and pay with Stripe test card `4242 4242 4242 4242`.
3. Click **Force-expire unpaid holds** to send an unpaid jacket to the next person without waiting 30 minutes.
4. Click **Reset demo** to start over.

Payment is recorded only by the Stripe webhook, not by the success page.

## Tests

```bash
npm test
```

These tests cover the inventory rules: first 3 offers, no second drop, expiry to person 4, 20 duplicate Stripe events, late payment refund, and the 3-jacket cap.

## Write-up

Fill this in after the run:

- Time spent:
- What the AI got wrong:
- How it was tested:
