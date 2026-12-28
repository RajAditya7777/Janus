/** Run: npx tsx scripts/check-companion.ts — audits every workflow and checks registry coverage. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { auditWorkflow } from "../lib/companion/actions";
import { ELEMENT_IDS } from "../lib/companion/registry";
import { WORKFLOW_IDS, buildWorkflow } from "../lib/companion/workflows";
import { parseControlCommand } from "../lib/companion/commands";
import { parseWake } from "../lib/companion/wake";
import { fixAccentMishearings } from "../lib/companion/whisper-local";
import { answersQuestion, isBareYesNo, isNoise, looksLikeAttempt, cleanNotes, fixEmailDomain, hasBookingIntent, isNo, isYes, looseSlot, parseSpelledLetters, saysBookNow, pickOrdinal, parseBookingDate, parseBookingTime, parseSpokenEmail, parseSpokenName, pickSlot, type Slot } from "../lib/companion/booking-voice";
import { isPromptEcho, STT_VOCABULARY } from "../lib/companion/stt-hint";
import { hasWakePhrase } from "../lib/companion/wake";
import { calGrid, calLayout } from "../lib/site/cal-layout";
import { GAITS, hopInPlace, newBody, stepBody, type Goal } from "../lib/companion/locomotion";

let failed = 0;
const fail = (m: string) => (failed++, console.error("✗", m));

// The speech model's own hint coming back must never count as something a visitor said.
if (hasWakePhrase(STT_VOCABULARY)) fail("speech hint contains the wake phrase");
for (const t of ["Freight Intelligence, Freight Settlement and Freight Finance", "Freight Finance, Freight Finance, Freight Finance", "No, no, no, no, no, no, no"]) if (!isPromptEcho(t)) fail(`not seen as an echo: ${t}`);
for (const t of ["Okay Jano, what does Janus do?", "book a demo", "How to book a demo?", "Freight Finance", "No, no", "a a d i t y a", "Tell me about Freight Settlement and Freight Finance", "Okay Jano, take me to the integrations page."]) if (isPromptEcho(t)) fail(`wrongly dropped: ${t}`);

// The calendar's day squares, as measured in the real Cal.com calendar (centre x from the middle, y from the top).
for (const [frameW, date, month, today, x, y] of [
  [1152, "2026-12-29", "2026-12", "2026-12-25", -63, 321],
  [1152, "2027-01-06", "2026-12", "2026-12-25", 0, 384],
  [1152, "2027-01-06", "2027-01", "2026-12-25", 0, 194],
  [1024, "2027-01-06", "2027-01", "2026-12-25", 8, 194],
  [1024, "2026-12-28", "2026-12", "2026-12-25", -118, 321],
  [880, "2027-01-31", "2027-01", "2026-12-25", -155, 383],
] as const) {
  const b = calLayout(frameW).day(date, month, today);
  if (!b || Math.abs(b.left + b.width / 2 - x) > 2 || Math.abs(b.top + b.height / 2 - y) > 2) fail(`calendar: ${date} at ${frameW}px is at ${JSON.stringify(b)}, wanted ${x},${y}`);
}
for (const [month, today, count, last] of [
  ["2027-01", "2027-01-14", 31, "2027-01-31"],
  ["2027-01", "2027-01-15", 37, "2027-02-13"],
  ["2027-02", "2027-02-20", 34, "2027-03-13"],
  ["2027-01", "2026-12-25", 31, "2027-01-31"],
] as const) {
  const days = calGrid(month, today).filter(Boolean);
  if (days.length !== count || days.at(-1) !== last) fail(`calendar grid ${month} on ${today}: ${days.length} days to ${days.at(-1)}`);
}

for (const id of WORKFLOW_IDS) {
  const p = auditWorkflow(buildWorkflow(id, { name: "Priya Shah", email: "p@acme.com", company: "Acme" }));
  if (p.length) fail(`${id}: ${p.join("; ")}`);
}

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));
const used = new Set<string>();
const quoted = new Set<string>();
const prefixes = new Set<string>();
const suffixes = new Set<string>();
for (const f of [...files("components"), ...files("app")]) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/data-companion="([\w-]+)"/g)) used.add(m[1]!);
  for (const m of src.matchAll(/["']([a-z][\w-]*)["']/g)) quoted.add(m[1]!);
  // Template ids like `faq-${i + 1}` or `${id}-body`.
  for (const m of src.matchAll(/`([a-z][\w-]*-)\$\{/g)) prefixes.add(m[1]!);
  for (const m of src.matchAll(/\}(-[a-z]+)`/g)) suffixes.add(m[1]!);
}
for (const id of used) if (!(ELEMENT_IDS as string[]).includes(id)) fail(`data-companion="${id}" is not in the registry`);
const covered = (id: string) => used.has(id) || quoted.has(id) || [...prefixes].some((p) => id.startsWith(p)) || [...suffixes].some((x) => id.endsWith(x));
for (const id of ELEMENT_IDS) if (!covered(id)) fail(`registry id ${id} has no element in the code`);

// Wake word: the name as accents and recognisers spell it, with and without a question after it.
const wakeCases: [string, boolean, string][] = [
  ["Okay Jano", true, ""],
  ["ok jaanu what does Janus do", true, "what does Janus do"],
  ["Hey Juno, book a demo.", true, "book a demo."],
  ["Hello Janu", true, ""],
  ["hi yano how does janus work", true, "how does janus work"],
  ["Okay, Jenna.", true, ""],
  ["Okay, Geno. What does Janus do?", true, "What does Janus do?"],
  ["Hey Jonah", true, ""],
  ["Jano.", true, ""],
  ["Hey, Jaan.", true, ""],
  ["Hijano, what is Janus?", true, "what is Janus?"],
  ["Hullo Jano", true, ""],
  ["Hey Chano", true, ""],
  ["Hello Gianno, book a demo", true, "book a demo"],
  ["Okay, so the invoices are late", false, ""],
  ["Hey, can you help?", false, ""],
  ["Jaanu, what is Janus?", true, "what is Janus?"],
  ["Janus is great", false, ""],
  ["Join us today", false, ""],
  ["what does Janus do", false, ""],
  ["I'm okay, thanks", false, ""],
];
for (const [said, woke, rest] of wakeCases) {
  const w = parseWake(said);
  if (w.woke !== woke || (woke && w.rest !== rest)) fail(`wake "${said}" → ${JSON.stringify(w)}`);
}
const fixed = fixAccentMishearings("What does Janice do for fright forwarders and their in voices?");
if (fixed !== "What does Janus do for freight forwarders and their invoices?") fail(`accent fix → "${fixed}"`);

const expect = (t: string, kind: string | null) => {
  const got = parseControlCommand(t)?.kind ?? null;
  if (got !== kind) fail(`"${t}" parsed as ${got}, expected ${kind}`);
};
expect("stop", "stop");
expect("next", "next");
expect("yes", "confirm");
expect("what does janus do for freight forwarders in europe", null);

// Physics: the pup keeps to real-world rules.
{
  const dt = 1 / 60;
  const run = (b: ReturnType<typeof newBody>, goal: Goal, secs: number, each?: () => void) => {
    let arrived = false;
    for (let i = 0; i < secs / dt; i++) {
      if (stepBody(b, goal, dt) === "arrived") arrived = true;
      each?.();
    }
    return arrived;
  };
  // A long trip at a trot: never faster than a trot, never past the goal, stops exactly there.
  const b = newBody(0, 600, 1);
  let maxV = 0;
  let maxX = 0;
  const ok = run(b, { x: 700, y: 600, gait: "trot" }, 6, () => ((maxV = Math.max(maxV, Math.abs(b.vx))), (maxX = Math.max(maxX, b.x))));
  if (!ok || Math.abs(b.x - 700) > 0.5) fail(`physics: trot trip ended at ${b.x.toFixed(1)}, arrived=${ok}`);
  if (maxV > GAITS.trot.speed + 0.5) fail(`physics: trot went ${maxV.toFixed(0)} px/s`);
  if (maxX > 700.5) fail(`physics: overshot to ${maxX.toFixed(1)}`);
  // Reversing: it slows to (almost) a stop before it turns around.
  const r = newBody(0, 600, 1);
  run(r, { x: 900, y: 600, gait: "gallop" }, 1.2);
  let turnedAt = -1;
  run(r, { x: 0, y: 600, gait: "gallop" }, 6, () => {
    if (turnedAt < 0 && r.facing === -1) turnedAt = Math.abs(r.vx);
  });
  if (turnedAt < 0 || turnedAt > 12) fail(`physics: turned around at ${turnedAt.toFixed(0)} px/s`);
  // Anywhere on the page: a diagonal trip keeps the speed limit and stops exactly on the spot.
  const d = newBody(700, 700, -1);
  let maxD = 0;
  const okD = run(d, { x: 150, y: 120, gait: "trot" }, 8, () => (maxD = Math.max(maxD, Math.hypot(d.vx, d.vy))));
  if (!okD || Math.hypot(d.x - 150, d.y - 120) > 0.5) fail(`physics: diagonal trip ended at ${d.x.toFixed(1)},${d.y.toFixed(1)}`);
  if (maxD > GAITS.trot.speed + 0.5) fail(`physics: diagonal trot went ${maxD.toFixed(0)} px/s`);
  // A jump in place goes up and lands back on the same spot.
  const h = newBody(300, 600, 1);
  hopInPlace(h, 120);
  let top = 600;
  run(h, { x: 300, y: 600, gait: "walk" }, 2, () => (top = Math.min(top, h.y)));
  if (h.y !== 600 || h.phase !== "ground" || 600 - top < 100 || 600 - top > 140) fail(`physics: hop peaked ${600 - top}px, ended y=${h.y} ${h.phase}`);
}

// Voice booking: what people say → a day, a time, a name, an email. "Now" is 3 Dec 2026, 4 pm.
{
  const now = new Date(2026, 11, 3, 16, 0);
  const dates: [string, string | null][] = [
    ["ok jano book it for 6th november 11 pm", "2027-11-06"],
    ["book it for 6th November 11 PM", "2027-11-06"],
    ["November 6", "2027-11-06"],
    ["sixth of november", "2027-11-06"],
    ["the 10th of December", "2026-12-10"],
    ["10 december at 1:30 pm", "2026-12-10"],
    ["december 7 1 30 p.m.", "2026-12-07"],
    ["twenty first december", "2026-12-21"],
    ["tomorrow at 8 pm", "2026-12-04"],
    ["day after tomorrow", "2026-12-05"],
    ["next monday", "2026-12-14"],
    ["monday", "2026-12-07"],
    ["the 7th", "2026-12-07"],
    ["3rd december", "2026-12-03"],
    // Exactly as the speech model writes them, with the full stop.
    ["Book it for the 4th of December.", "2026-12-04"],
    ["Book it for the 6th of March.", "2027-03-06"],
    ["Book it for the 4th. December.", "2026-12-04"],
    ["December 4.", "2026-12-04"],
    ["The 6th of January at 1:30 p.m.", "2027-01-06"],
    ["Tomorrow.", "2026-12-04"],
    ["Next Monday.", "2026-12-14"],
    ["5 jan 2027", "2027-01-05"],
    ["07/12", "2026-12-07"],
    ["31 november", null],
    ["book a demo", null],
    ["11 pm", null],
  ];
  for (const [text, want] of dates) {
    const got = parseBookingDate(text, now);
    if (got !== want) fail(`booking date: "${text}" → ${got}, wanted ${want}`);
  }
  const times: [string, string | null][] = [
    ["book it for 6th november 11 pm", "23:00 exact"],
    ["6th november 11 p.m.", "23:00 exact"],
    ["november 6 11 pm", "23:00 exact"],
    ["10 december at 1:30 pm", "13:30 exact"],
    ["december 7 1 30 pm", "13:30 exact"],
    ["eleven thirty pm", "23:30 exact"],
    ["at eleven at night", "23:00 exact"],
    ["8 in the morning", "08:00 exact"],
    ["half past six pm", "18:30 exact"],
    ["noon", "12:00 exact"],
    ["ok book it for 1.30 pm", "13:30 exact"],
    ["book it for 1.30 PM.", "13:30 exact"],
    ["book it for 130 pm", "13:30 exact"],
    ["ok book it for one thirty PM", "13:30 exact"],
    ["book it for 1:30 P.M.", "13:30 exact"],
    ["at 11", "11:00 guess"],
    ["23:15", "23:15 exact"],
    ["the 6th of november", null],
    ["tomorrow", null],
  ];
  for (const [text, want] of times) {
    const t = parseBookingTime(text);
    const got = t ? `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")} ${t.exact ? "exact" : "guess"}` : null;
    if (got !== want) fail(`booking time: "${text}" → ${got}, wanted ${want}`);
  }
  const slots: Slot[] = [{ iso: "2026-12-07T08:00:00.000Z", date: "2026-12-07", h: 13, m: 30 }];
  if (!pickSlot(slots, "2026-12-07", { h: 13, m: 30, exact: true })) fail("pickSlot: 1:30 pm should match");
  if (!pickSlot(slots, "2026-12-07", { h: 1, m: 30, exact: false })) fail("pickSlot: a bare 1:30 should also try 1:30 pm");
  if (pickSlot(slots, "2026-12-07", { h: 23, m: 0, exact: true })) fail("pickSlot: 11 pm must not match");
  for (const [text, want] of [["book it for 130", true], ["1.30", true], ["one thirty", true], ["book it for 9", false], ["yes", false]] as [string, boolean][]) {
    const got = !!looseSlot(slots, "2026-12-07", text);
    if (got !== want) fail(`looseSlot: "${text}" → ${got}, wanted ${want}`);
  }
  if (pickOrdinal("the first one", 3) !== 0 || pickOrdinal("last one", 3) !== 2 || pickOrdinal("second", 1) !== null) fail("pickOrdinal");
  for (const text of ["book a demo", "can you schedule a call", "ok jano book it for 6th november", "I want to speak with the team"]) if (!hasBookingIntent(text)) fail(`intent: "${text}" should be a booking request`);
  for (const text of ["what is a demo", "how does janus work", "11 pm"]) if (hasBookingIntent(text)) fail(`intent: "${text}" is not a booking request`);
  const names: [string, string | null][] = [
    ["my name is aditya raj", "Aditya Raj"],
    ["Aditya Raj.", "Aditya Raj"],
    ["it's priya shah and my email is p at x dot com", "Priya Shah"],
    ["yes", "Yes"],
    ["a d i t y a space r a j", "Aditya Raj"],
    ["A. D. I. T. Y. A. space R. A. J.", "Aditya Raj"],
    ["my first name is priya last name shah", "Priya Shah"],
  ];
  for (const [text, want] of names) if (parseSpokenName(text) !== want) fail(`name: "${text}" → ${parseSpokenName(text)}, wanted ${want}`);
  const emails: [string, string | null][] = [
    ["priya at acme dot com", "priya@acme.com"],
    ["my email is priya dot shah at acme dot co dot uk", "priya.shah@acme.co.uk"],
    ["p r i y a at the rate acme dot com", "priya@acme.com"],
    ["priya eight eight at acme dot com", "priya88@acme.com"],
    ["priya double zero at acme dot com", "priya00@acme.com"],
    ["priya at gmail dot con", "priya@gmail.com"],
    ["priya at g mail dot com", "priya@gmail.com"],
    ["a d i t y a at gmail", "aditya@gmail.com"],
    ["Priya.shah at jim.com", "priya.shah@gmail.com"],
    ["priya@acme.com", null],
    ["no thanks", null],
  ];
  if (!parseSpelledLetters("a d i t y a space r a j") || parseSpelledLetters("my name is aditya")) fail("parseSpelledLetters");
  if (fixEmailDomain("gmale.con") !== "gmail.com" || fixEmailDomain("hotmail") !== "hotmail.com") fail("fixEmailDomain");
  for (const t of ["no", "nope thanks", "nothing", "no notes"]) if (!isNo(t)) fail(`isNo: ${t}`);
  for (const t of ["yes", "yeah sure", "please add a note"]) if (!isYes(t)) fail(`isYes: ${t}`);
  if (isYes("no") || isNo("yes please")) fail("yes/no cross");
  // Said while Jano is asking (all from a real recording): only true answers count.
  for (const t of ["Yes.", "Yeah.", "Ya", "yes please", "No, thank you."]) if (!isBareYesNo(t)) fail(`isBareYesNo: ${t}`);
  for (const t of ["book it", "say yes to book it", "yes or no", "now"]) if (isBareYesNo(t)) fail(`isBareYesNo should not: ${t}`);
  for (const t of ["Thank you very much.", "Praise be to God.", "Thank you for watching this video and see you"]) if (!isNoise(t)) fail(`isNoise: ${t}`);
  for (const t of ["Yes.", "No, thank you.", "Aditya Raj.", "29"]) if (isNoise(t)) fail(`isNoise should not: ${t}`);
  const chat = "As you can see, Jano is adding itself by its own";
  for (const ph of ["date", "name", "confirm_name", "email", "confirm_email", "notes_ask", "confirm_book"] as const)
    for (const t of [chat, "Thank you very much.", "Praise be to God."]) {
      if (answersQuestion(ph, t, true)) fail(`answersQuestion ${ph}: "${t}" is not an answer`);
      if (looksLikeAttempt(ph, t)) fail(`looksLikeAttempt ${ph}: "${t}" is not an attempt`);
    }
  const answers: [Parameters<typeof answersQuestion>[0], string][] = [["date", "29th December."], ["date", "Ya"], ["name", "My name is Aditya Raj."], ["name", "Aditya Raj."], ["confirm_name", "Yes."], ["email", "aditya.raj at gmail.com"], ["confirm_email", "Yeah."], ["notes_ask", "No, thank you."], ["confirm_book", "Yes."]];
  for (const [ph, t] of answers) if (!answersQuestion(ph, t, true)) fail(`answersQuestion ${ph}: "${t}" is an answer`);
  if (!looksLikeAttempt("email", "Aditya Raj gmail com") || !looksLikeAttempt("date", "29 of the Sambhava Gita.")) fail("looksLikeAttempt");
  for (const t of ["yes", "confirm and book it", "book it", "yeah go ahead"]) if (!saysBookNow(t)) fail(`saysBookNow: ${t}`);
  for (const t of ["no", "what was the time again", "change my email"]) if (saysBookNow(t)) fail(`saysBookNow should not: ${t}`);
  if (cleanNotes("please write that I want to see the pricing, that's it") !== "I want to see the pricing") fail(`cleanNotes: ${cleanNotes("please write that I want to see the pricing, that's it")}`);
  for (const [text, want] of emails) {
    const got = parseSpokenEmail(text);
    // Already-typed addresses are fine too.
    if (text === "priya@acme.com" ? got !== null && got !== text : got !== want) fail(`email: "${text}" → ${got}, wanted ${want}`);
  }
}

console.log(failed ? `${failed} problem(s)` : `✓ ${WORKFLOW_IDS.length} workflows audited, ${ELEMENT_IDS.length} registry elements present on the pages`);
process.exit(failed ? 1 : 0);
