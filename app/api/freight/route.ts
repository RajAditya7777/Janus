import { NextResponse } from "next/server";
import { z } from "zod";
import { BROWSER_CALLABLE_TOOLS } from "@/lib/companion/actions";
import { runFreightTool } from "@/lib/server/freight";
import { clientKey, limiter, tooMany } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

const Body = z.object({
  tool: z.enum(BROWSER_CALLABLE_TOOLS),
  args: z.record(z.string(), z.string().max(64)).default({}),
});

/** Read-only freight lookups for the browser (workflows and the dashboard). Write tools are not reachable. */
export async function POST(req: Request) {
  const rl = limiter("freight", { burst: 12, perMinute: 60 }).take(clientKey(req));
  if (!rl.ok) return tooMany(rl.retryAfterMs);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: { message: "Invalid request" } }, { status: 400 });
  const out = await runFreightTool(parsed.data.tool, parsed.data.args);
  return NextResponse.json({ ok: out.ok, provenance: out.source, ms: out.ms, ...out.data, card: out.card });
}
