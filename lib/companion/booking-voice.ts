/**
 * Voice booking helpers: turn what the visitor says ("book it for 6th November 11 PM", "my name is
 * Aditya Raj", "aditya at gmail dot com") into a day, a time, a name and an email, and look up the
 * real free times of the Janus calendar. Pure functions except `fetchSlots`; no DOM.
 */

import { CAL_LINK } from "@/lib/site/booking";

// ───────────────────────────── numbers & words ─────────────────────────────

const CARD: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
};
const ORD: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
};
const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
  august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
};
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Lower-case, no punctuation noise, "p.m." → "pm", "twenty-first" → "twenty first", "6th" → "6". */
function clean(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b([ap])\.\s?m\.?/g, "$1m")
    .replace(/\b(\d{1,2})\s*(?:st|nd|rd|th)\b/g, "$1")
    .replace(/[,;!?]/g, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " ") // "4th of December." ends in a full stop; "1.30" keeps its dot
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A number (digits, cardinal or ordinal word, "twenty first") at token i. */
function readNum(tokens: string[], i: number): { n: number; len: number } | null {
  const t = tokens[i];
  if (!t) return null;
  if (/^\d{1,4}$/.test(t)) return { n: Number(t), len: 1 };
  const base = ORD[t] ?? CARD[t];
  if (base === undefined) return null;
  if (base === 20 || base === 30 || base === 40 || base === 50) {
    const next = tokens[i + 1];
    const add = next ? (ORD[next] ?? CARD[next]) : undefined;
    if (add !== undefined && add >= 1 && add <= 9) return { n: base + add, len: 2 };
  }
  return { n: base, len: 1 };
}

/** Words like "eleven" or "twenty first" become digits, so the patterns below only deal with digits. */
function digitise(text: string): string {
  const tokens = clean(text).split(" ");
  const out: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i]!;
    const num = /^\d/.test(t) ? null : readNum(tokens, i);
    // "second" is also an ordinary word: it only counts as a number right before a month ("second of March").
    if (num && !(t === "second" && !(MONTHS[tokens[i + 1] ?? ""] || tokens[i + 1] === "of"))) {
      out.push(String(num.n));
      i += num.len;
    } else {
      out.push(t);
      i++;
    }
  }
  return out.join(" ");
}

// ───────────────────────────── date ─────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();

/** Today as YYYY-MM-DD in the local time zone. */
export function todayYmd(now = new Date()): string {
  return ymd(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDaysYmd(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(y, m - 1, d + days);
  return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

/** A day with no year means its next occurrence: "6 November" in December is next November. */
function nextOccurrence(month: number, day: number, now: Date): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const today = todayYmd(now);
  for (const year of [now.getFullYear(), now.getFullYear() + 1, now.getFullYear() + 2]) {
    if (day > daysIn(year, month)) continue;
    const candidate = ymd(year, month, day);
    if (candidate >= today) return candidate;
  }
  return null;
}

/** "6th November", "November 6", "the 6th", "tomorrow", "next Monday", "06/11" → YYYY-MM-DD. */
export function parseBookingDate(text: string, now = new Date()): string | null {
  const t = digitise(text);
  const today = todayYmd(now);

  if (/\bday after tomorrow\b/.test(t)) return addDaysYmd(today, 2);
  if (/\btomorrow\b/.test(t)) return addDaysYmd(today, 1);
  if (/\b(today|tonight)\b/.test(t)) return today;

  const tokens = t.split(" ");
  const isClock = (tok?: string) => !!tok && /^(am|pm|oclock|o'clock|a|p)$/.test(tok);

  // Month name next to a day number: "6 november", "november 6", "6 of november".
  for (let i = 0; i < tokens.length; i++) {
    const month = MONTHS[tokens[i]!];
    if (!month || (tokens[i] === "may" && !tokens.some((x, j) => j !== i && /^\d{1,2}$/.test(x)))) continue;
    const before = tokens[i - 1] === "of" ? tokens[i - 2] : tokens[i - 1];
    const after = tokens[i + 1];
    const yearTok = [tokens[i + 1], tokens[i + 2]].find((x) => x && /^20\d\d$/.test(x));
    let day: number | null = null;
    if (before && /^\d{1,2}$/.test(before)) day = Number(before);
    if (day === null && after && /^\d{1,2}$/.test(after) && !isClock(tokens[i + 2])) day = Number(after);
    if (day === null) continue;
    if (yearTok) {
      const y = Number(yearTok);
      return day <= daysIn(y, month) ? ymd(y, month, day) : null;
    }
    return nextOccurrence(month, day, now);
  }

  // Numeric "6/11" or "06-11-2026": day first, as most of the world writes it.
  const num = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/.exec(text);
  if (num) {
    const d = Number(num[1]);
    const m = Number(num[2]);
    if (num[3]) {
      const y = num[3].length === 2 ? 2000 + Number(num[3]) : Number(num[3]);
      return m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m) ? ymd(y, m, d) : null;
    }
    return nextOccurrence(m, d, now);
  }

  // A weekday: "monday", "next friday".
  for (let i = 0; i < tokens.length; i++) {
    const wd = WEEKDAYS.indexOf(tokens[i]!);
    if (wd === -1) continue;
    const todayWd = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getDay();
    let ahead = (wd - todayWd + 7) % 7;
    if (ahead === 0) ahead = 7;
    if (tokens[i - 1] === "next" && ahead < 7) ahead += 7;
    return addDaysYmd(today, ahead);
  }

  // Just a day of the month: "the 6th" / "on the 10th" (the original text still has the suffix).
  const bare = /\b(?:the|on)\s+(\d{1,2})(?:st|nd|rd|th)\b|\b(\d{1,2})(?:st|nd|rd|th)\b/i.exec(text) ?? /\bthe (\d{1,2})\b(?!\s*(?::|am|pm|a\.m|p\.m))/i.exec(text);
  if (bare) {
    const day = Number(bare[1] ?? bare[2]);
    const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
    for (let k = 0; k < 14; k++) {
      const month = ((tm - 1 + k) % 12) + 1;
      const year = ty + Math.floor((tm - 1 + k) / 12);
      if (day >= 1 && day <= daysIn(year, month) && (k > 0 || day >= td)) return ymd(year, month, day);
    }
  }
  return null;
}

// ───────────────────────────── time ─────────────────────────────

export interface SpokenTime {
  h: number; // 0-23 (12-hour guess when `exact` is false)
  m: number;
  /** am/pm was said (or implied), so only this exact time matches. */
  exact: boolean;
}

/** "11 pm", "11:30 p.m.", "1 30 pm", "eleven at night", "half past six pm", "noon", "at 11" → a time. */
export function parseBookingTime(text: string): SpokenTime | null {
  // The day ("6 November", "November 6") must not be mistaken for an hour: cut it out first.
  const monthRe = Object.keys(MONTHS).join("|");
  const noDate = digitise(text)
    .replace(new RegExp(`\\b\\d{1,2}\\s+(?:of\\s+)?(?:${monthRe})\\b(?:\\s+20\\d\\d)?`, "g"), " ")
    .replace(new RegExp(`\\b(?:${monthRe})\\s+\\d{1,2}\\b(?!\\s*(?::|am|pm))(?:\\s+20\\d\\d)?`, "g"), " ");
  const t = noDate.replace(/\bhalf past (\d{1,2})\b/g, "$1:30").replace(/\bquarter past (\d{1,2})\b/g, "$1:15").replace(/\bquarter to (\d{1,2})\b/g, (_, h: string) => `${Number(h) - 1}:45`);
  if (/\bnoon\b|\bmidday\b/.test(t)) return { h: 12, m: 0, exact: true };
  if (/\bmidnight\b/.test(t)) return { h: 0, m: 0, exact: true };

  const part = /\b(morning|afternoon|evening|night)\b/.exec(t)?.[1];
  const meridian = (explicit: string | undefined): "am" | "pm" | null => {
    if (explicit) return explicit as "am" | "pm";
    if (part === "morning") return "am";
    if (part) return "pm";
    return null;
  };
  const make = (hh: number, mm: number, mer: "am" | "pm" | null): SpokenTime | null => {
    if (mm < 0 || mm > 59) return null;
    if (mer) {
      if (hh < 1 || hh > 12) return null;
      return { h: (hh % 12) + (mer === "pm" ? 12 : 0), m: mm, exact: true };
    }
    if (hh === 0 || (hh >= 13 && hh <= 23)) return { h: hh, m: mm, exact: true };
    if (hh < 1 || hh > 12) return null;
    return { h: hh % 12, m: mm, exact: false };
  };

  let m =
    /\b(\d{1,2})[:. ](\d{2})\s*(am|pm)\b/.exec(t) ?? // 11:30 pm, 1.30 pm, 1 30 pm
    /\b(\d{1,2})(\d{2})\s*(am|pm)\b/.exec(t) ?? //      130 pm, 1130 pm
    /\b(\d{1,2}):(\d{2})\b()/.exec(t); //                23:15
  if (m) return make(Number(m[1]), Number(m[2]), meridian(m[3] || undefined));
  m = /\b(\d{1,2})\s*(am|pm)\b/.exec(t);
  if (m) return make(Number(m[1]), 0, meridian(m[2]));
  m = /\b(\d{1,2})\s*(?:o'?clock|oclock)\b/.exec(t);
  if (m) return make(Number(m[1]), 0, meridian(undefined));
  m = /\b(\d{1,2})\s+(?:in the |at |this )?(?:morning|afternoon|evening|night)\b/.exec(t);
  if (m) return make(Number(m[1]), 0, meridian(undefined));
  m = /\b(?:at|by|around|for)\s+(\d{1,2})\b(?!\s*(?:am|pm|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/.exec(t);
  if (m) return make(Number(m[1]), 0, meridian(undefined));
  return null;
}

// ───────────────────────────── slots ─────────────────────────────

export interface Slot {
  /** UTC instant, what Cal.com's `slot` parameter wants. */
  iso: string;
  /** Local day, YYYY-MM-DD. */
  date: string;
  h: number;
  m: number;
}

const [CAL_USER, CAL_SLUG] = CAL_LINK.split("/") as [string, string];

/** Free times of the booking calendar between two days (inclusive), in the visitor's time zone. */
export async function fetchSlots(from: string, to: string, timeZone: string, signal?: AbortSignal): Promise<Slot[]> {
  const url = `https://api.cal.com/v2/slots?username=${encodeURIComponent(CAL_USER)}&eventTypeSlug=${encodeURIComponent(CAL_SLUG)}&start=${from}&end=${to}&timeZone=${encodeURIComponent(timeZone)}`;
  const res = await fetch(url, { headers: { "cal-api-version": "2024-09-04" }, signal });
  if (!res.ok) throw new Error(`slots HTTP ${res.status}`);
  const body = (await res.json()) as { data?: Record<string, { start: string }[]> };
  const out: Slot[] = [];
  for (const list of Object.values(body.data ?? {})) {
    for (const s of list) {
      // "2026-12-07T13:30:00.000+05:30": already in the visitor's zone, so the clock reads straight off.
      const date = s.start.slice(0, 10);
      const h = Number(s.start.slice(11, 13));
      const m = Number(s.start.slice(14, 16));
      out.push({ iso: new Date(s.start).toISOString(), date, h, m });
    }
  }
  return out.sort((a, b) => a.iso.localeCompare(b.iso));
}

/** The free slot on `date` that matches what was said ("11 pm" → 23:00; a bare "at 1" also tries 13:00). */
export function pickSlot(slots: Slot[], date: string, time: SpokenTime): Slot | null {
  const day = slots.filter((s) => s.date === date);
  const wanted = time.exact ? [time.h] : [time.h, (time.h + 12) % 24];
  return day.find((s) => s.m === time.m && wanted.includes(s.h)) ?? null;
}

/**
 * When the strict parse fails (speech recognisers write "1.30", "130 PM", "one thirty"), a free time that
 * the numbers in the sentence point at: "book it for 130" with a 1:30 pm slot. Only when exactly one fits.
 */
export function looseSlot(slots: Slot[], date: string, text: string): Slot | null {
  const nums = (digitise(text).match(/\d+/g) ?? []).map(Number).filter((n) => n < 2400);
  if (!nums.length) return null;
  const hits = slots.filter((s) => {
    if (s.date !== date) return false;
    const h12 = s.h % 12 === 0 ? 12 : s.h % 12;
    return (
      nums.includes(h12 * 100 + s.m) || nums.includes(s.h * 100 + s.m) ||
      ((nums.includes(h12) || nums.includes(s.h)) && (s.m === 0 || nums.includes(s.m)))
    );
  });
  return hits.length === 1 ? hits[0]! : null;
}

/** "the first one", "second", "last one", "earliest" → an index into the day's `count` times. */
export function pickOrdinal(text: string, count: number): number | null {
  const t = text.toLowerCase();
  if (/\b(first|earliest|1st)\b/.test(t)) return 0;
  if (/\b(second|2nd)\b/.test(t) && count > 1) return 1;
  if (/\b(third|3rd)\b/.test(t) && count > 2) return 2;
  if (/\b(last|latest)\b/.test(t)) return count - 1;
  return null;
}

// ───────────────────────────── speaking about them ─────────────────────────────

/** "7 December" (with the weekday when asked). */
export function sayDate(date: string, withWeekday = false): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const wd = WEEKDAY_NAMES[new Date(y, m - 1, d).getDay()]!;
  return `${withWeekday ? `${wd} ` : ""}${d} ${MONTH_NAMES[m - 1]}`;
}

/** "1:30 pm", "11 pm". */
export function sayTime(h: number, m: number): string {
  const mer = h >= 12 ? "pm" : "am";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hh}:${pad(m)} ${mer}` : `${hh} ${mer}`;
}

/** "Mon 7 Dec at 1:30 pm, Tue 8 Dec at 2:30 pm" for the first few free slots. */
export function sayUpcoming(slots: Slot[], max = 3): string {
  const byDay = new Map<string, Slot>();
  for (const s of slots) if (!byDay.has(s.date)) byDay.set(s.date, s);
  return [...byDay.values()]
    .slice(0, max)
    .map((s) => `${sayDate(s.date, true)} at ${sayTime(s.h, s.m)}`)
    .join(", ");
}

// ───────────────────────────── name & email ─────────────────────────────

/**
 * "a d i t y a space r a j" → "Aditya Raj". Letters spoken one by one (recognisers write "A. D. I.", "a-d-i",
 * "eight" for "a" is not guessed). Null unless most of the words are single letters.
 */
export function parseSpelledLetters(text: string): string | null {
  const toks = text.toLowerCase().replace(/[.,;:!?'-]/g, " ").split(/\s+/).filter(Boolean);
  const letters = toks.filter((t) => /^[a-z]$/.test(t)).length;
  if (toks.length < 3 || letters < 3 || letters / toks.filter((t) => t !== "space").length < 0.7) return null;
  const words: string[] = [];
  let cur = "";
  for (const t of toks) {
    if (/^[a-z]$/.test(t)) cur += t;
    else if (t === "space" || t === "next" || t === "then") {
      if (cur) words.push(cur);
      cur = "";
    } else if (/^(?:capital|letter|and)$/.test(t)) continue;
    else return null;
  }
  if (cur) words.push(cur);
  const name = words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
  return name.length >= 2 && name.length <= 60 ? name : null;
}

/** "my name is aditya raj" → "Aditya Raj". Null when it doesn't look like a name. */
export function parseSpokenName(text: string): string | null {
  const spelled = parseSpelledLetters(text);
  if (spelled) return spelled;
  // Recognisers join first and last name in odd ways ("Newton/Davis", "Newton-Davis", "Newton, Davis",
  // "NewtonDavis", or the word "slash"): all of these mean a plain space.
  let v = text
    .trim()
    .replace(/[.!?,]+$/g, "")
    .replace(/\b(?:forward slash|back ?slash|slash|dash|hyphen)\b/gi, " ")
    .replace(/\s*[\/\\|_,;+\-\u2010-\u2015]+\s*/g, " ")
    .replace(/(\p{L}{2,})\.(?=\p{L}{2,})/gu, "$1 ")
    .replace(/(\p{Ll}{3,})(?=\p{Lu}\p{Ll})/gu, "$1 ")
    .trim();
  v = v.replace(/\b(?:first name|last name|surname)\s+(?:is\s+)?/gi, " ").replace(/\s+/g, " ").trim();
  v = v.replace(/^(?:ok(?:ay)?|yes|yeah|sure|so|um+|uh+)[ ,]+/i, "");
  if (/^my\s+\w+\s+\w+/i.test(v) && !/^my (?:full )?name\b/i.test(v)) v = v.replace(/^my\s+/i, "");
  v = v.replace(/^(?:my (?:full )?name(?: is|'s)?|(?:the )?name is|this is|i am|i'm|it's|it is|call me|you can call me|name)\s+/i, "");
  v = v.replace(/\s+(?:and|my)\s+(?:my\s+)?(?:email|e-mail|mail).*$/i, "").replace(/[.!?,]+$/g, "").trim();
  if (v.length < 2 || v.length > 60 || !/^[\p{L} .'-]+$/u.test(v) || v.split(/\s+/).length > 5) return null;
  return v.replace(/\p{L}+/gu, (w) => (w === w.toLowerCase() ? w[0]!.toUpperCase() + w.slice(1) : w));
}

const DIGIT_WORDS: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };

/** "aditya at gmail dot com", "a d i t y a at the rate gmail dot com", "john eight eight at x dot io" → an address. */
export function parseSpokenEmail(text: string): string | null {
  let v = text.toLowerCase().trim().replace(/[!?,]+$/g, "");
  v = v.replace(/^(?:ok(?:ay)?|yes|so|um+|uh+)[ ,]+/, "");
  v = v.replace(/^(?:my )?(?:e-?mail(?: id| address)?|mail(?: id)?)(?: is|:)?\s+/, "").replace(/^(?:it(?:'s| is)|that(?:'s| is))\s+/, "");
  v = v.replace(/\.$/, "");
  // Spoken punctuation. "at the rate (of)" is how it is dictated in India.
  v = v
    .replace(/\s+at the rate(?: of)?\s+/g, "@")
    .replace(/\s+at\s+/g, "@")
    .replace(/\s+(?:dot|period|point)\s+/g, ".")
    .replace(/\s+(?:dash|hyphen|minus)\s+/g, "-")
    .replace(/\s+(?:underscore|under score)\s+/g, "_");
  // Spoken digits only in front of the "@": "double eight" and "eight eight" → 88.
  const at = v.indexOf("@");
  if (at === -1) return null;
  const local = v
    .slice(0, at)
    .replace(/\bdouble (\w+)/g, (_, w: string) => (DIGIT_WORDS[w] ? DIGIT_WORDS[w]!.repeat(2) : `${w} ${w}`))
    .split(/\s+/)
    .map((w) => DIGIT_WORDS[w] ?? w)
    .join("");
  const domain = fixEmailDomain(v.slice(at + 1).replace(/\s+/g, ""));
  const email = `${local}@${domain}`;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 120 ? email : null;
}

/** Recognisers mishear the big mail providers and ".com": "gmale.con", "g mail", "hot mail". */
export function fixEmailDomain(domain: string): string {
  let d = domain.toLowerCase();
  d = d.replace(/^(?:jim|gim|jimail|gimail|gemail)\.com$/, "gmail.com").replace(/^(?:g-?mail|gmale|gmeil|gmial|jmail|gmai|gmall|gmaill)(?=\.|$)/, "gmail")
    .replace(/^(?:hot-?mail|hotmale|hotmeil)(?=\.|$)/, "hotmail")
    .replace(/^(?:yahoo|yahu|yaho|ya-?hoo)(?=\.|$)/, "yahoo")
    .replace(/^(?:outlook|out-?look|outluk)(?=\.|$)/, "outlook")
    .replace(/^(?:icloud|i-?cloud)(?=\.|$)/, "icloud");
  // Only the well-known providers get a missing ".com" added.
  if (/^(?:gmail|hotmail|yahoo|outlook|icloud)$/.test(d)) d += ".com";
  return d.replace(/\.(?:con|cam|come|kom|calm|comm)$/, ".com").replace(/\.(?:in|co\.in)$/, (m) => m);
}

/** An address as it should be read aloud: "aditya at gmail dot com". */
export function sayEmail(email: string): string {
  return email.replace("@", " at ").replace(/\./g, " dot ").replace(/_/g, " underscore ").replace(/-/g, " dash ");
}

/** A name or address read letter by letter so the visitor can check the spelling: "a, d, i, t, y, a". */
export function spellOut(value: string): string {
  return value.replace(/[a-z0-9]+/gi, (w) => (w.length > 1 && /^[a-z]+$/i.test(w) ? w.split("").join(", ") : w)).replace(/\./g, " dot ").replace(/@/g, " at ").replace(/_/g, " underscore ").replace(/-/g, " dash ");
}

// ───────────────────────────── intent ─────────────────────────────

/** "book a demo", "schedule a call", "book it for 6th November", "talk to the team". */
const BOOKING_INTENT =
  /\b(book|schedule|set ?up|arrange|reserve|fix)\b.*\b(demo|meeting|call|slot|appointment|it|one)\b|\b(demo|meeting|call|appointment)\b.*\b(book|schedule)\b|\b(talk|speak) (to|with) (sales|the team|someone|a human)\b|\b(show (me |us )?(a |the )?demo|demo please|i want (a|to see a) demo)\b/i;

export function hasBookingIntent(text: string): boolean {
  return BOOKING_INTENT.test(text);
}

/** The visitor wants to change what was already chosen: "different day", "change the time". */
export function wantsChange(text: string): "date" | "time" | null {
  const t = text.toLowerCase();
  if (!/\b(change|different|another|wrong|instead|reschedule|other)\b/.test(t)) return null;
  if (/\b(day|date)\b/.test(t)) return "date";
  if (/\b(time|slot)\b/.test(t)) return "time";
  return null;
}

// ───────────────────────────── notes & confirmation ─────────────────────────────

/** A plain "no" / "nothing" / "no notes": for "add additional notes?". */
export function isNo(text: string): boolean {
  return /^\s*(?:no|nope|nah|nothing|no thanks|no thank you|not really|skip|skip it|that'?s all|none|no notes|no need)\b/i.test(text);
}

/** A plain yes: "yes", "yeah sure", "please do", "go ahead". Never matches inside a longer sentence of other content. */
export function isYes(text: string): boolean {
  return /^\s*(?:yes+|yeah|yea|ya+h?|yep|yup|haan|sure|ok(?:ay)?|please|go ahead|do it|correct|right|that'?s right|absolutely|of course|confirm(?:ed)?|book it|book|confirm and book)\b/i.test(text);
}

/** "Please confirm and book it", "confirm", "book it": a clear instruction to book. */
export function saysBookNow(text: string): boolean {
  return /\b(?:confirm|book it|book this|book that|go ahead and book|schedule it)\b/i.test(text) || (isYes(text) && text.trim().split(/\s+/).length <= 5);
}

const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** What Whisper "hears" in room noise and silence. Nobody said it, so it is never an answer. */
export function isNoise(text: string): boolean {
  const t = text.toLowerCase().replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  return !/\d/.test(text) && (!t || /^(?:(?:ok(?:ay)?|so) )?(?:thank you(?: (?:very|so) much)?|thanks(?: a lot)?|thank(?:s| you) for (?:watching|listening).*|(?:please )?(?:like and )?subscribe.*|praise be to god|you|bye(?: bye)?|see you.*|well done|u+h+|u+m+|h+m+)$/.test(t));
}

/** Just "yes" or "no" (never a piece of a question Jano is reading out, like "book it"). */
export function isBareYesNo(text: string): boolean {
  return /^\W*(?:yes+|yeah|yea|ya+h?|yep|yup|haan|no|nope|nah)(?:[\s,.!]+(?:yes+|yeah|please|no|thank you|thanks|correct|right|it is|that'?s right))*\W*$/i.test(text);
}

export type AskPhase = "date" | "name" | "confirm_name" | "email" | "confirm_email" | "notes_ask" | "notes" | "confirm_book" | "done";

/**
 * Said while Jano is still asking: is it really the answer? The visitor may be talking to someone else (or
 * to a camera), so anything that doesn't clearly answer this question is ignored without a word.
 */
export function answersQuestion(phase: AskPhase, text: string, dayShown = false): boolean {
  if (isNoise(text)) return false;
  const n = wordCount(text);
  const done = n <= 4 && /\b(?:done|finished)\b/i.test(text);
  const yesNo = n <= 5 && (isYes(text) || isNo(text));
  switch (phase) {
    case "date":
      return done || (n <= 14 && !!(parseBookingDate(text) || parseBookingTime(text))) || (dayShown && (yesNo || (n <= 5 && pickOrdinal(text, 3) !== null)));
    case "name":
      return done || !!parseSpelledLetters(text) || (!!parseSpokenName(text) && (/\b(?:name is|name's|i am|i'm|call me)\b/i.test(text) || (n <= 3 && !yesNo && text.trim().split(/\s+/).every((w) => /^\p{Lu}/u.test(w)))));
    case "confirm_name":
      return done || yesNo || !!parseSpelledLetters(text);
    case "email":
      return done || !!parseSpokenEmail(text);
    case "confirm_email":
      return done || yesNo || !!parseSpokenEmail(text);
    case "notes_ask":
      return done || yesNo;
    case "notes":
      return true;
    case "confirm_book":
      return yesNo || (n <= 8 && saysBookNow(text));
    default:
      return false;
  }
}

/**
 * Not understood, but was it at least meant as an answer? Only then is it worth saying "I didn't catch
 * that". Longer talk with nothing of the kind in it was for somebody else: Jano just keeps listening.
 */
export function looksLikeAttempt(phase: AskPhase, text: string): boolean {
  if (isNoise(text)) return false;
  const n = wordCount(text);
  if (phase === "email" || phase === "confirm_email") return n <= 4 || /@|\b(?:at the rate|dot|g ?mail|e-?mail|mail|yahoo|outlook|hotmail)\b|\.(?:com|in|org|net|io)\b/i.test(text) || !!parseSpelledLetters(text);
  if (phase === "date") return n <= 4 || (n <= 14 && (/\d/.test(text) || new RegExp(`\\b(?:${Object.keys(MONTHS).filter((m) => m !== "may" && m !== "mar").join("|")}|${WEEKDAYS.join("|")})\\b`, "i").test(text)));
  return n <= 6;
}

/** Cleans dictated notes: removes lead-ins ("write", "add a note that") and trailing "that's it". */
export function cleanNotes(text: string): string {
  let v = text.trim();
  v = v.replace(/^(?:ok(?:ay)?|yes|yeah|sure|so|um+|uh+)[ ,]+/i, "");
  v = v.replace(/^(?:please\s+)?(?:write|add|put|type|note)(?: down)?(?: (?:a )?note)?(?: that| saying)?[: ]+/i, "");
  v = v.replace(/[ ,]+(?:that'?s it|that is all|that'?s all|done)[.!]*$/i, "");
  v = v.replace(/\s+/g, " ").trim();
  if (v.length > 500) v = v.slice(0, 500);
  return v ? v[0]!.toUpperCase() + v.slice(1) : "";
}
