import { releaseJackets } from "@/lib/reservation";

export async function POST() {
  try {
    const offers = await releaseJackets();
    return Response.json({ offers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Drop failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
