"use client";

import { useEffect, useState } from "react";

export function Countdown({ expiresAt }: { expiresAt: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(msLeft(expiresAt));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  if (remaining === null) {
    return <p className="font-medium">Time left: --:--</p>;
  }

  if (remaining <= 0) {
    return <p className="font-medium text-red-600">This hold has expired.</p>;
  }

  const totalSeconds = Math.floor(remaining / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return (
    <p className="font-medium">
      Time left: {minutes}:{seconds.toString().padStart(2, "0")}
    </p>
  );
}

function msLeft(expiresAt: string) {
  return new Date(expiresAt).getTime() - Date.now();
}
