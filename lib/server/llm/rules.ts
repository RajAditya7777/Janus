import "server-only";
import { CompanionReplySchema, type Card, type CompanionReply, type FreightTool, type View } from "@/lib/companion/actions";
import { FAQ } from "@/lib/companion/knowledge";
import { PET_NAME } from "@/lib/companion/registry";
import { buildWorkflow, type WorkflowId, type WorkflowParams } from "@/lib/companion/workflows";
import { runFreightTool } from "../freight";

/**
 * Deterministic planner: keywords to a workflow, a freight lookup or a short fact.
 * Used when no LLM is configured, when the LLM fails, and to guarantee that clear action
 * requests ("book a demo", "show me the money flow") always end in the walkthrough.
 */

export interface Intent {
  workflow?: WorkflowId;
  tool?: FreightTool;
  view?: View;
}

export const INTENTS: [RegExp, Intent][] = [
  [/\b(book|schedule|set ?up|arrange|request)\b.*\b(demo|meeting|call)\b|\b(demo|meeting|call)\b.*\b(book|schedule)\b|\b(talk|speak) (to|with) (sales|the team|someone|a human)\b|\bbook (it|one|a slot)\b/i, { workflow: "book_demo" }],
  [/\b(how (do|to) i fill|fill (the|this|in the) form|where do i (type|enter|put)|form help|show me the form)\b/i, { workflow: "form_help" }],
  [/\b(show (me |us )?the demo|play the demo|demo game)\b/i, { workflow: "money_flow" }],
  [/\b(money|cash) (flow|moves?|journey)\b|\bhow (does )?(the )?money (move|flow)|\border to cash\b|\bplay\b|\bgame\b|\bwalk me through (the )?flow\b|\bshow me how (it|janus) works\b/i, { workflow: "money_flow" }],
  [/\b(tour|show me around|i'?m new|new here|overview of the (site|page)|guide me)\b/i, { workflow: "janus_tour" }],
  [/\b(leak|leakage|losing money|lose money|over ?budget|overcharg(e|ed|es)? (on|in) my)\b/i, { tool: "detect_money_leakage" }],
  [/\b(who owes|receivables?|unpaid|outstanding invoices?|owe us|owes me)\b/i, { tool: "list_receivables" }],
  [/\b(financ(e|ing) (my|an|this|the) invoice|cash (today|now|advance)|advance|financing offers?|get paid (now|faster|early))\b/i, { tool: "get_financing_offers" }],
  [/\b(dashboard|my (freight )?data|freight health|financial health|my numbers|live data|how am i doing)\b/i, { workflow: "live_freight_health" }],
  [/\b(how many shipments|shipment stats?|my shipments)\b/i, { tool: "get_shipment_stats" }],
];

export function detectIntent(utterance: string): Intent | null {
  return INTENTS.find(([re]) => re.test(utterance))?.[1] ?? null;
}

/** Pull "my name is X", an email and "from/at Company" out of what the visitor said. */
export function extractDemoParams(text: string): WorkflowParams {
  const name = /\b(?:my name is|i am|i'?m|this is)\s+([A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+)?)/u.exec(text)?.[1];
  const email = /[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}/i.exec(text)?.[0];
  const company = /\b(?:from|at|with|company is|work for)\s+([A-Z][\p{L}0-9&.'-]*(?:\s+[A-Z][\p{L}0-9&.'-]*){0,3})/u.exec(text)?.[1];
  const bad = /^(Janus|Jano|Monday|Tuesday|Wednesday|Thursday|Friday|Next|This)$/;
  return {
    name: name && !bad.test(name) ? name : undefined,
    email,
    company: company && !bad.test(company) ? company : undefined,
  };
}

const TOOL_LINES: Record<FreightTool, (d: Record<string, unknown>) => string> = {
  get_financial_health: (d) => `You have ${d.count} invoices waiting to be paid, worth ${d.total}. That's cash stuck in your business, and Freight Finance can unlock it today.`,
  detect_money_leakage: (d) => (Number(d.count) ? `I found ${d.count} shipments that cost more than planned, ${d.total} leaking in total. Freight Settlement catches these before you pay.` : "Good news: no shipment cost more than planned."),
  get_shipment_stats: (d) => `There are ${d.totalShipments} shipments on file, and ${d.shipmentsWithUnpaidInvoices} still have unpaid invoices worth ${d.unpaidValue}.`,
  list_receivables: (d) => `${d.count} invoices are open. Here's who owes you, biggest first.`,
  get_financing_offers: (d) => (d.bestNet ? `For ${d.receivable}, the best simulated offer: ${d.bestNet}. You'd decide; I never finance anything for you.` : String(d.error ?? "There's no open invoice to finance.")),
};

export async function planWithRules(utterance: string): Promise<CompanionReply> {
  const intent = detectIntent(utterance);
  const base = { engine: "rules" as const, toolCalls: [], cards: [] as Card[] };

  if (intent?.workflow) {
    const params = intent.workflow === "book_demo" ? extractDemoParams(utterance) : {};
    const speech =
      intent.workflow === "book_demo"
        ? "Let's book your demo. I'll open the form and help you fill it in."
        : intent.workflow === "money_flow"
          ? "Let's follow one shipment from order to cash. Watch the money move!"
          : intent.workflow === "janus_tour"
            ? "Quick tour! Follow me."
            : intent.workflow === "form_help"
              ? "Sure! I'll point at each box for you."
            : "Let me pull up your live freight numbers.";
    return CompanionReplySchema.parse({ ...base, speech, workflow: buildWorkflow(intent.workflow, params) });
  }

  if (intent?.tool) {
    const out = await runFreightTool(intent.tool);
    return CompanionReplySchema.parse({
      ...base,
      speech: out.ok ? TOOL_LINES[intent.tool](out.data) : "I couldn't reach the freight data just now.",
      cards: out.card ? [out.card] : [],
      toolCalls: [{ tool: intent.tool, ok: out.ok, provenance: out.source, ms: out.ms }],
      suggestions: ["Find money leaks", "Who owes me?", "Get cash today"].slice(0, 3),
    });
  }

  if (/^(hi|hello|hey|yo|namaste|hola|good (morning|afternoon|evening))\b/i.test(utterance.trim())) {
    return CompanionReplySchema.parse({
      ...base,
      speech: `Hi! I'm ${PET_NAME}, your guide to Janus. I can explain what Janus does, show you how the money moves, or book you a demo.`,
      suggestions: ["What does Janus do?", "Show me the money flow", "Book a demo"],
    });
  }

  const faq = FAQ.find((f) => f.match.test(utterance));
  if (faq) {
    return CompanionReplySchema.parse({
      ...base,
      speech: faq.answer,
      workflow: faq.workflow ? buildWorkflow(faq.workflow as WorkflowId) : undefined,
      suggestions: faq.suggestions ?? [],
    });
  }

  return CompanionReplySchema.parse({
    ...base,
    speech: "I can explain Janus, show you how money moves from order to cash, check your live freight data, read an invoice PDF, or book a demo. What would help?",
    suggestions: ["What does Janus do?", "Show me the money flow", "Find money leaks", "Book a demo"],
    needsClarification: true,
  });
}
