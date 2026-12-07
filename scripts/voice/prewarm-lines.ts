/**
 * Prints (as JSON) the lines Jano says most, split into the exact chunks the site sends to the voice
 * server, so `npm run voice` can have Colab prepare them in the background. A prepared line plays at
 * once instead of taking a few seconds to generate.
 *
 * Sources: every journey's lines, the page summaries, the fixed booking lines in the provider, the quick
 * replies in rules.ts, and scripts/voice/prewarm.txt (extra lines, one per line).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PAGE_IDS } from "../../lib/companion/registry";
import { PAGE_BRIEFS, WORKFLOW_IDS, buildWorkflow } from "../../lib/companion/workflows";
import { FAQ } from "../../lib/companion/knowledge";
import { splitForSpeech } from "../../lib/companion/voice-server";

const root = join(__dirname, "..", "..");
const lines = new Set<string>();
const add = (t?: string) => t && !t.includes("{{") && !t.includes("${") && lines.add(t.replace(/\s+/g, " ").trim());

// Most-said first: the extra list (greetings, booking), then the provider's lines and quick replies,
// then the journeys. The GPU prepares them in this order.
for (const l of readFileSync(join(root, "scripts/voice/prewarm.txt"), "utf8").split("\n")) if (l.trim() && !l.startsWith("#")) add(l);


// Fixed lines in the provider (any plain sentence literal, including those inside conditionals) and
// the quick replies. A few may never be spoken; preparing them costs only background GPU time.
const sentence = /"((?:[^"\\\n]|\\.){12,}?[.!?])"/g;
for (const m of readFileSync(join(root, "components/companion/CompanionProvider.tsx"), "utf8").matchAll(sentence)) if (/\s/.test(m[1]!)) add(m[1]!.replace(/\\"/g, '"'));
for (const m of readFileSync(join(root, "lib/server/llm/rules.ts"), "utf8").matchAll(/^\s+\w+: "([^"]+)",$/gm)) add(m[1]);

for (const id of WORKFLOW_IDS) {
  const pages = id === "go_to_page" ? PAGE_IDS : [undefined];
  for (const page of pages) for (const step of buildWorkflow(id, page ? { page } : {}).steps) add("say" in step ? (step.say as string | undefined) : undefined);
}
Object.values(PAGE_BRIEFS).forEach(add);
for (const f of FAQ) add(f.answer);

const chunks = new Set<string>();
for (const l of lines) for (const c of splitForSpeech(l)) chunks.add(c);
process.stdout.write(JSON.stringify([...chunks]));
