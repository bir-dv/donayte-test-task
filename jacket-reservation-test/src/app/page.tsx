import { Suspense } from "react";
import { Dashboard } from "@/app/dashboard";

export default function Home() {
  return (
    <Suspense fallback={<p className="px-6 py-10">Loading waitlist...</p>}>
      <Dashboard />
    </Suspense>
  );
}
