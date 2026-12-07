import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Voice diagnostics from the page (localhost and the Colab tunnel only): printed to the server log as [client] lines. */
export async function POST(req: Request) {
  const host = req.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1|[a-z0-9-]+\.trycloudflare\.com)(:\d+)?$/.test(host)) return NextResponse.json({ ok: false }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { ua?: string; events?: string[] } | null;
  for (const e of (body?.events ?? []).slice(0, 200)) console.info(`[client] ${String(e).slice(0, 200)}`);
  return NextResponse.json({ ok: true });
}
