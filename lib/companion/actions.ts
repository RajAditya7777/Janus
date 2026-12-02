import { z } from "zod";
import { ELEMENT_IDS, getElement, PAGE_IDS, type ElementId } from "./registry";

/**
 * The strict action schema. This is the only vocabulary the LLM has to affect the page.
 * Every step is parsed here (server, after the LLM) and checked again by the guide engine
 * (client, before execution). No step can carry code, selectors or URLs.
 */

const Target = z.enum(ELEMENT_IDS as [ElementId, ...ElementId[]]);
const Page = z.enum(PAGE_IDS as [string, ...string[]]);
const Say = z.string().min(1).max(400);

/** Read-only freight-mcp tools the browser may trigger during a workflow (via /api/freight). */
export const BROWSER_CALLABLE_TOOLS = [
  "get_financial_health",
  "detect_money_leakage",
  "get_shipment_stats",
  "list_receivables",
  "get_financing_offers",
] as const;
export type FreightTool = (typeof BROWSER_CALLABLE_TOOLS)[number];

/** Site UI the pet can open: only the official booking calendar (the same one the demo buttons open). */
export const VIEWS = ["booking"] as const;

/** Progress the booking calendar reports: a day picked, a time picked (details form shown), booked. */
export const CAL_EVENTS = ["cal_date", "cal_form", "cal_booked"] as const;
export type View = (typeof VIEWS)[number];

export const StepSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("navigate_to_page"), page: Page, say: Say.optional() }),
  /** Move the pet beside the element, spotlight it and speak. */
  z.object({ type: z.literal("point"), target: Target, say: Say }),
  /** Open one of the companion's own views (the money-flow game, the demo form, the freight dashboard). */
  z.object({ type: z.literal("show"), view: z.enum(VIEWS), say: Say.optional() }),
  /** Ask the user to fill a field; resolves once the field validates. May offer a confirmed autofill. */
  z.object({
    type: z.literal("request_input"),
    target: Target,
    say: Say,
    suggestedValue: z.string().max(120).optional(),
  }),
  /** Call a read-only freight tool. `{{result.path}}` placeholders in `say` read its output. */
  z.object({
    type: z.literal("call_tool"),
    tool: z.enum(BROWSER_CALLABLE_TOOLS),
    args: z.record(z.string(), z.string()).default({}),
    say: Say,
    target: Target.optional(),
  }),
  /** Wait until the visitor does something inside the booking calendar (pick a day, pick a time…). */
  z.object({ type: z.literal("wait_for_event"), event: z.enum(CAL_EVENTS), target: Target.optional(), say: Say }),
  /** Wait until the user clicks the element themselves. The engine never clicks. */
  z.object({ type: z.literal("wait_for_user_action"), target: Target, say: Say }),
  /** Terminal safety step: the user presses the final button; the workflow ends here. */
  z.object({ type: z.literal("stop_before_signing"), target: Target, say: Say }),
  z.object({ type: z.literal("celebrate"), say: Say }),
]);

export type Step = z.infer<typeof StepSchema>;

export const WorkflowSchema = z.object({
  id: z.string().min(1).max(48),
  title: z.string().min(1).max(80),
  steps: z.array(StepSchema).min(1).max(24),
});
export type Workflow = z.infer<typeof WorkflowSchema>;

// ───────── Data cards: built by the server from tool results, never by the model ─────────

const Money = z.object({ label: z.string().max(60), value: z.string().max(40), tone: z.enum(["neutral", "good", "warn", "bad"]).default("neutral") });

export const CardSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("metrics"),
    title: z.string().max(60),
    source: z.enum(["live", "sample"]),
    items: z.array(Money).max(6),
  }),
  z.object({
    kind: z.literal("list"),
    title: z.string().max(60),
    source: z.enum(["live", "sample"]),
    rows: z.array(z.object({ left: z.string().max(80), sub: z.string().max(80).optional(), right: z.string().max(40), tone: z.enum(["neutral", "good", "warn", "bad"]).default("neutral") })).max(8),
    footnote: z.string().max(160).optional(),
  }),
  z.object({
    kind: z.literal("document"),
    title: z.string().max(80),
    fields: z.array(z.object({ label: z.string().max(40), value: z.string().max(80) })).max(10),
    verdict: z.object({ tone: z.enum(["good", "warn", "bad", "neutral"]), text: z.string().max(200) }).optional(),
  }),
]);
export type Card = z.infer<typeof CardSchema>;

/** What the orchestrator returns to the browser for one user turn. */
export const CompanionReplySchema = z.object({
  speech: z.string().min(1).max(800),
  workflow: WorkflowSchema.optional(),
  /** A single-step "look here" without starting a workflow. */
  point: z.object({ target: Target, say: Say.optional() }).optional(),
  /** A companion view to open alongside the answer. */
  view: z.enum(VIEWS).optional(),
  cards: z.array(CardSchema).max(3).default([]),
  toolCalls: z.array(z.object({ tool: z.string(), ok: z.boolean(), provenance: z.string().optional(), ms: z.number() })).default([]),
  suggestions: z.array(z.string().max(48)).max(4).default([]),
  engine: z.enum(["llm", "rules"]),
  needsClarification: z.boolean().default(false),
});
export type CompanionReply = z.infer<typeof CompanionReplySchema>;

/**
 * Semantic checks Zod can't express: safety invariants that must hold for every workflow,
 * whoever authored it. Returns problems; an empty array means safe to run.
 */
export function auditWorkflow(wf: Workflow): string[] {
  const problems: string[] = [];
  wf.steps.forEach((s, i) => {
    if (!("target" in s) || !s.target) return;
    const el = getElement(s.target);
    if (!el) return problems.push(`step ${i}: unknown target ${s.target}`);
    if (s.type === "request_input" && !el.fillable) problems.push(`step ${i}: ${s.target} is not an input the companion may fill`);
    if (s.type === "request_input" && el.sensitive) problems.push(`step ${i}: ${s.target} is sensitive`);
  });
  const signIdx = wf.steps.findIndex((s) => s.type === "stop_before_signing");
  if (signIdx !== -1 && signIdx !== wf.steps.length - 1) problems.push("stop_before_signing must be the last step");
  return problems;
}

/** Template rendering for `{{result.a.b}}` / `{{field:id}}`. Unknown paths render as "…" rather than throwing. */
export function renderTemplate(text: string, ctx: { result?: unknown; fields?: Record<string, string> }): string {
  return text.replace(/\{\{\s*(result\.[\w.]+|field:[\w-]+)\s*\}\}/g, (_, key: string) => {
    if (key.startsWith("field:")) return ctx.fields?.[key.slice(6)] ?? "…";
    const value = key
      .slice(7)
      .split(".")
      .reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined), ctx.result);
    if (typeof value === "number") return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return value == null ? "…" : String(value);
  });
}
