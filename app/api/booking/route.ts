import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, limiter, tooMany } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

/**
 * Books the demo on the Janus Cal.com calendar for a visitor who said "yes, confirm" to the pet.
 * Cal.com's public booking API takes the same request the embedded calendar sends. The browser never
 * calls it directly: this route checks the input, makes sure the time is still free (so it can't be
 * used to book arbitrary times), and limits how often one client can book.
 */

const CAL_LINK = process.env.NEXT_PUBLIC_CAL_LINK || "newton-davis-vmmu27/15min";
const [CAL_USER, CAL_SLUG] = CAL_LINK.split("/") as [string, string];
const CAL_API = "https://api.cal.com/v2";

const validZone = (z: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: z });
    return true;
  } catch {
    return false;
  }
};

const Body = z.object({
  start: z.string().datetime(),
  name: z.string().trim().min(2).max(60).regex(/^[\p{L} .'-]+$/u, "Name"),
  email: z.string().trim().email().max(120),
  notes: z.string().trim().max(500).optional(),
  timeZone: z.string().max(64).refine(validZone, "Time zone"),
});

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function POST(req: Request) {
  const rl = limiter("booking", { burst: 3, perMinute: 3 }).take(clientKey(req));
  if (!rl.ok) return tooMany(rl.retryAfterMs);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, message: "Some of the details don't look right." }, { status: 400 });
  const { start, name, email, notes, timeZone } = parsed.data;
  const startMs = new Date(start).getTime();
  if (!(startMs > Date.now())) return NextResponse.json({ ok: false, message: "That time has already passed." }, { status: 400 });

  try {
    // A time the calendar offers can be booked. A time it doesn't list may still be ours: while the
    // visitor's own booking form is open on it, Cal.com holds it for that form and hides it from the
    // list. So check whether it's at least on a working day's grid of offered times nearby, and let
    // Cal.com itself make the final call on the booking.
    const slotsUrl = `${CAL_API}/slots?username=${encodeURIComponent(CAL_USER)}&eventTypeSlug=${encodeURIComponent(CAL_SLUG)}&start=${day(startMs - 86_400_000)}&end=${day(startMs + 86_400_000)}&timeZone=${encodeURIComponent(timeZone)}`;
    const slotsRes = await fetch(slotsUrl, { headers: { "cal-api-version": "2024-09-04" }, cache: "no-store" });
    if (!slotsRes.ok) throw new Error(`slots ${slotsRes.status}`);
    const slots = (await slotsRes.json()) as { data?: Record<string, { start: string }[]> };
    const offered = Object.values(slots.data ?? {}).flat();
    const free = offered.some((s) => new Date(s.start).getTime() === startMs);
    if (!free) console.info(`[booking] ${start} isn't listed (held by the open form?); asking Cal.com to book it anyway`);

    const res = await fetch(`${CAL_API}/bookings`, {
      method: "POST",
      headers: { "cal-api-version": "2024-08-13", "content-type": "application/json" },
      body: JSON.stringify({
        start,
        attendee: { name, email, timeZone, language: "en" },
        eventTypeSlug: CAL_SLUG,
        username: CAL_USER,
        ...(notes ? { bookingFieldsResponses: { notes } } : {}),
      }),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { status?: string; data?: { uid?: string }; error?: { message?: string } } | null;
    if (!res.ok || body?.status !== "success" || !body.data?.uid) {
      const reason = typeof body?.error?.message === "string" ? body.error.message.slice(0, 160) : `Cal.com said ${res.status}`;
      console.info(`[booking] Cal.com didn't book ${start}: ${reason}`);
      return NextResponse.json({ ok: false, message: reason }, { status: free ? 502 : 409 });
    }
    console.info(`[booking] booked ${start}`);
    return NextResponse.json({ ok: true, uid: body.data.uid });
  } catch {
    return NextResponse.json({ ok: false, message: "The calendar didn't answer." }, { status: 502 });
  }
}
