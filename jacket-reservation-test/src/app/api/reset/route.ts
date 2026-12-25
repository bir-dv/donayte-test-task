import { resetDemo } from "@/lib/reservation";

export async function POST() {
  try {
    await resetDemo();
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reset failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
