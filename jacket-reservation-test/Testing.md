# Testing and AI limitations

This note covers the jacket reservation test: 3 returned jackets, 50 people waiting, 30-minute private payment holds, and protection against overselling or double charging.

Testing was done locally with a Next.js app, a Supabase database, and a Stripe test account.

## 1. Testing summary

### Environment

- App: Next.js reservation demo at `http://localhost:3000`
- Database: Supabase
- Payments: Stripe test mode, card `4242 4242 4242 4242`
- Webhooks: Stripe CLI forwarding to `/api/stripe/webhook`

To avoid waiting a full 30 minutes, some holds were expired by moving `expires_at` into the past and then running the same expiry logic the app uses in production.

### Results

| # | Test | Result |
|---|---|---|
| 1 | Release 3 jackets to a waitlist of 50 | Passed. Persons 1, 2, and 3 received private payment links. The other 47 remained waiting. |
| 2 | Successful Stripe payment | Passed. A completed Checkout payment marked the jacket sold and the person paid. |
| 3 | Stripe webhook delivery | Passed. `checkout.session.completed` reached the app and returned HTTP 200. |
| 4 | Unpaid hold moves to the next person | Passed. Person 1 did not pay. After the hold expired, Jacket 1 was offered to Person 4. |
| 5 | Payment as the hold expires | Passed. After payment, expiry was processed. The jacket stayed with the payer and was not offered to the next person. Sold count did not increase twice. |
| 6 | Duplicate Stripe webhook | Passed. The same `checkout.session.completed` event was replayed 20 times. Every replay returned 200. The jacket stayed sold once. |
| 7 | Inventory cap | Passed. During live testing, sold jackets never exceeded 3. |
| 8 | Automated rule tests | Passed. `npm test` completed 6/6 checks for first-3 offers, no second drop, expiry to the next person, 20 duplicate events, late-payment handling, and the 3-jacket cap. |

### What the live checks confirmed

- Only 3 jackets can be held or sold at a time.
- A private link is required to pay.
- An unpaid expired hold moves to the next waiting person.
- A successful payment keeps the jacket with the payer, even if expiry is processed immediately afterwards.
- Replaying the same Stripe message does not sell the jacket again or charge the person twice.

## 2. AI limitations summary

The AI helped build and test the app, but several outputs were incomplete or incorrect and had to be corrected during the run.

1. **Database setup was not complete on the first pass.**  
   The first schema used delete and update statements that Supabase rejected, so Reset demo failed. The SQL functions also could not find `gen_random_bytes`, so the first jacket release failed until the schema was corrected.

2. **Local webhook setup was easy to misunderstand.**  
   A Stripe Dashboard webhook cannot reach `localhost`. Local testing required the Stripe CLI. A generic `stripe trigger payment_intent.succeeded` also did not prove jacket fulfillment, because the app sells a jacket only on `checkout.session.completed` for a real reservation.

3. **Payment confirmation depended on webhook configuration.**  
   An early successful Stripe payment did not update the reservation until webhook forwarding and the signing secret were in place. The success page alone was not enough.

4. **Some first implementations missed runtime constraints.**  
   Examples included the countdown timer causing a page hydration mismatch, and package installation advice that conflicted with the project’s Node type versions.

5. **The AI could describe a passing test before the live path had been proven.**  
   Unit tests covered the reservation rules, but the client scenarios still needed live checks against Stripe and the database. Those live checks were completed later.

These issues were found during testing and corrected before the live checks above were recorded as passed.
