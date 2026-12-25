"use server";

import { revalidatePath } from "next/cache";
import { expireUnpaidHolds, releaseJackets, resetDemo } from "@/lib/reservation";

export async function releaseJacketsAction() {
  await releaseJackets();
  revalidatePath("/");
}

export async function expireHoldsAction() {
  await expireUnpaidHolds(false);
  revalidatePath("/");
}

export async function forceExpireHoldsAction() {
  await expireUnpaidHolds(true);
  revalidatePath("/");
}

export async function resetDemoAction() {
  await resetDemo();
  revalidatePath("/");
}
