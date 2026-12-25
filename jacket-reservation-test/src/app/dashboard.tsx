import { getDashboardState } from "@/lib/reservation";
import {
  expireHoldsAction,
  forceExpireHoldsAction,
  releaseJacketsAction,
  resetDemoAction,
} from "@/app/actions";
import type { Jacket, Offer, WaitlistPerson } from "@/types/reservation";

export async function Dashboard() {
  const loaded = await loadDashboard();
  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-2xl font-semibold">Database is not ready yet</h1>
        <p className="mt-3 text-zinc-600">
          Run <code>supabase/schema.sql</code> in the Supabase SQL editor, then
          refresh this page.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-xl bg-zinc-100 p-4 text-sm text-zinc-900">
          {loaded.message}
        </pre>
      </div>
    );
  }

  const { jackets, waitlist, offers } = loaded;
  const activeOffers = offers.filter((offer) => offer.status === "active");
  const soldCount = jackets.filter((jacket) => jacket.status === "sold").length;
  const peopleById = new Map(waitlist.map((person) => [person.id, person]));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-10">
      <header className="flex flex-col gap-2">
        <p className="text-sm uppercase tracking-wide text-zinc-500">
          Stripe test mode reservation
        </p>
        <h1 className="text-3xl font-semibold">3 returned jackets, 50 waiting</h1>
        <p className="max-w-2xl text-zinc-600">
          The first 3 people in line get a private 30-minute payment link. If
          they do not pay, the jacket moves to the next person. The shop never
          sells more than 3 jackets and never charges the same payment twice.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <Stat label="Jackets sold" value={`${soldCount} / 3`} />
        <Stat label="Active holds" value={String(activeOffers.length)} />
        <Stat
          label="Still waiting"
          value={String(waitlist.filter((person) => person.status === "waiting").length)}
        />
      </section>

      <section className="flex flex-wrap gap-3">
        <form action={releaseJacketsAction}>
          <button className="rounded-full bg-black px-4 py-2 text-white" type="submit">
            3 jackets returned
          </button>
        </form>
        <form action={expireHoldsAction}>
          <button className="rounded-full border px-4 py-2" type="submit">
            Release expired holds
          </button>
        </form>
        <form action={forceExpireHoldsAction}>
          <button className="rounded-full border px-4 py-2" type="submit">
            Force-expire unpaid holds
          </button>
        </form>
        <form action={resetDemoAction}>
          <button className="rounded-full border px-4 py-2" type="submit">
            Reset demo
          </button>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-medium">Active private links</h2>
        {activeOffers.length === 0 ? (
          <p className="text-zinc-600">No active holds. Release the 3 jackets to start.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {activeOffers.map((offer) => {
              const person = peopleById.get(offer.waitlist_id);
              return (
                <li key={offer.id} className="rounded-xl border p-4">
                  <p className="font-medium">
                    Jacket {offer.jacket_id} → {person?.name} (#{person?.position})
                  </p>
                  <p className="text-sm text-zinc-600">
                    Expires {new Date(offer.expires_at).toISOString()}
                  </p>
                  <a className="break-all text-sm underline" href={`/pay/${offer.token}`}>
                    /pay/{offer.token}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-medium">Jackets</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {jackets.map((jacket) => (
            <li key={jacket.id} className="rounded-xl border p-4">
              Jacket {jacket.id}: {jacket.status}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-medium">Waitlist</h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="min-w-full text-left text-sm">
              <thead className="bg-zinc-50 text-zinc-900">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {waitlist.map((person) => (
                <tr key={person.id} className="border-t">
                  <td className="px-3 py-2">{person.position}</td>
                  <td className="px-3 py-2">{person.name}</td>
                  <td className="px-3 py-2">{person.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

async function loadDashboard(): Promise<
  | { ok: true; jackets: Jacket[]; waitlist: WaitlistPerson[]; offers: Offer[] }
  | { ok: false; message: string }
> {
  try {
    const state = await getDashboardState();
    return { ok: true, ...state };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load dashboard";
    return { ok: false, message };
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border p-4">
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </div>
  );
}
