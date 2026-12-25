import { expireUnpaidHolds } from "@/lib/reservation";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { force?: boolean };
    const offers = await expireUnpaidHolds(Boolean(body.force));
    return Response.json({ offers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Expire failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
