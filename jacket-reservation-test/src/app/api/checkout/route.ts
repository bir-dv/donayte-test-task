import { createCheckoutForToken } from "@/lib/reservation";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { token?: string };
    if (!body.token) {
      return Response.json({ error: "Missing token" }, { status: 400 });
    }

    const result = await createCheckoutForToken(body.token);
    if ("error" in result) {
      return Response.json({ error: result.error }, { status: result.status });
    }

    return Response.json({ url: result.url });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Checkout failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
