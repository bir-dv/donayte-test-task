import { Suspense } from "react";
import {
  expireUnpaidHolds,
  getOfferByToken,
  syncOfferPaymentFromStripe,
} from "@/lib/reservation";
import { Countdown } from "@/app/pay/[token]/countdown";
import { PayButton } from "@/app/pay/[token]/pay-button";

export default function PayPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<p className="px-6 py-10">Loading payment link...</p>}>
      <PayContent params={params} />
    </Suspense>
  );
}

async function PayContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  await expireUnpaidHolds(false);
  await syncOfferPaymentFromStripe(token);
  const found = await getOfferByToken(token);

  if (!found) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <h1 className="text-2xl font-semibold">Link not found</h1>
        <p className="mt-3 text-zinc-600">This private payment link is not valid.</p>
      </main>
    );
  }

  const { offer, person } = found;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-16">
      <p className="text-sm uppercase tracking-wide text-zinc-500">Private payment link</p>
      <h1 className="text-3xl font-semibold">Jacket {offer.jacket_id}</h1>
      <p>
        Reserved for {person.name} (#{person.position}).
      </p>

      {offer.status === "paid" ? (
        <p className="font-medium text-green-700">Payment received. This jacket is yours.</p>
      ) : null}

      {offer.status === "refunded" ? (
        <p className="font-medium text-red-600">
          This payment was refunded because the hold had already moved to the next person.
        </p>
      ) : null}

      {offer.status === "expired" ? (
        <p className="font-medium text-red-600">
          This hold expired. The jacket was offered to the next person in line.
        </p>
      ) : null}

      {offer.status === "active" ? (
        <>
          <Countdown expiresAt={offer.expires_at} />
          <PayButton token={token} />
          <p className="text-sm text-zinc-600">
            Use Stripe test card 4242 4242 4242 4242. Any future date and any CVC.
          </p>
        </>
      ) : null}
    </main>
  );
}
