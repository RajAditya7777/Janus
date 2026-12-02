/** Run: npx tsx scripts/check-companion.ts — audits every workflow and checks registry coverage. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { auditWorkflow } from "../lib/companion/actions";
import { ELEMENT_IDS } from "../lib/companion/registry";
import { WORKFLOW_IDS, buildWorkflow } from "../lib/companion/workflows";
import { parseControlCommand } from "../lib/companion/commands";

let failed = 0;
const fail = (m: string) => (failed++, console.error("✗", m));

for (const id of WORKFLOW_IDS) {
  const p = auditWorkflow(buildWorkflow(id, { name: "Priya Shah", email: "p@acme.com", company: "Acme" }));
  if (p.length) fail(`${id}: ${p.join("; ")}`);
}

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));
const used = new Set<string>();
for (const f of [...files("components"), ...files("app")]) {
  for (const m of readFileSync(f, "utf8").matchAll(/data-companion="([\w-]+)"|\bid: "([a-z]+-[\w-]+)"/g)) used.add((m[1] ?? m[2])!);
  for (const m of readFileSync(f, "utf8").matchAll(/<Field id="([\w-]+)"/g)) used.add(m[1]!);
}
for (const id of used) if (!(ELEMENT_IDS as string[]).includes(id)) fail(`data-companion="${id}" is not in the registry`);
for (const id of ELEMENT_IDS) if (!used.has(id)) fail(`registry id ${id} has no element in the code`);

const expect = (t: string, kind: string | null) => {
  const got = parseControlCommand(t)?.kind ?? null;
  if (got !== kind) fail(`"${t}" parsed as ${got}, expected ${kind}`);
};
expect("stop", "stop");
expect("next", "next");
expect("yes", "confirm");
expect("what does janus do for freight forwarders in europe", null);

console.log(failed ? `${failed} problem(s)` : `✓ ${WORKFLOW_IDS.length} workflows audited, ${used.size} elements covered`);
process.exit(failed ? 1 : 0);
