/** Run: npx tsx scripts/check-companion.ts — audits every workflow and checks registry coverage. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { auditWorkflow } from "../lib/companion/actions";
import { ELEMENT_IDS } from "../lib/companion/registry";
import { WORKFLOW_IDS, buildWorkflow } from "../lib/companion/workflows";
import { parseControlCommand } from "../lib/companion/commands";
import { parseWake } from "../lib/companion/wake";
import { fixAccentMishearings } from "../lib/companion/whisper-local";

let failed = 0;
const fail = (m: string) => (failed++, console.error("✗", m));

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

console.log(failed ? `${failed} problem(s)` : `✓ ${WORKFLOW_IDS.length} workflows audited, ${ELEMENT_IDS.length} registry elements present on the pages`);
process.exit(failed ? 1 : 0);
