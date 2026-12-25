"use client";

import { useState } from "react";

export function PayButton({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function startCheckout() {
    setPending(true);
    setError(null);

    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = (await response.json()) as { url?: string; error?: string };

    if (!response.ok || !data.url) {
      setPending(false);
      setError(data.error ?? "Could not start checkout");
      return;
    }

    window.location.href = data.url;
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        className="rounded-full bg-black px-5 py-3 text-white disabled:opacity-60"
        disabled={pending}
        onClick={startCheckout}
        type="button"
      >
        {pending ? "Opening Stripe..." : "Pay for this jacket"}
      </button>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  );
}
