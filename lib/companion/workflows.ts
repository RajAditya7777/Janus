import type { Step, Workflow } from "./actions";
import { SLOT_OPTIONS, VOLUME_OPTIONS } from "./registry";

/**
 * Hand-authored Janus journeys. Each is a plain list of schema steps, audited before it runs.
 * Planners take params from the conversation (e.g. the name the visitor already said).
 */

export const WORKFLOW_IDS = [
  "janus_tour",
  "money_flow",
  "book_demo",
  "explain_intelligence",
  "explain_settlement",
  "explain_finance",
  "show_integrations",
  "live_freight_health",
  "form_help",
] as const;
export type WorkflowId = (typeof WORKFLOW_IDS)[number];

export interface WorkflowParams {
  name?: string;
  email?: string;
  company?: string;
  volume?: string;
  slot?: string;
}

const closest = <T extends readonly string[]>(options: T, value?: string) =>
  value ? options.find((o) => o.toLowerCase() === value.toLowerCase()) : undefined;

export function buildWorkflow(id: WorkflowId, params: WorkflowParams = {}): Workflow {
  const w = (title: string, steps: Step[]): Workflow => ({ id, title, steps });
  switch (id) {
    case "janus_tour":
      return w("Janus in 60 seconds", [
        { type: "point", target: "hero", say: "Janus is the financial operating system for global freight. Goods move, and Janus makes the money move just as fast." },
        { type: "point", target: "product-intelligence", say: "One: Freight Intelligence. Messy carrier rates become clean rates and quotes, with your margin on every line." },
        { type: "point", target: "product-settlement", say: "Two: Freight Settlement. Every carrier invoice is checked against your contract before you pay a cent." },
        { type: "point", target: "product-finance", say: "Three: Freight Finance. Payments settle fast, and unpaid invoices turn into cash today." },
        { type: "point", target: "order-to-cash", say: "Put together, it's order in, cash out, with Janus doing the busywork in the middle." },
        { type: "point", target: "integrations", say: "And it plugs into what you already use: CargoWise, SAP, Xero, your inbox and the big carriers." },
        { type: "point", target: "cta-schedule-demo", say: "That's Janus! Want the hands-on version? I can open the demo form for you." },
      ]);
    case "money_flow":
      return w("How the money moves", [{ type: "show", view: "money_flow" }]);
    case "book_demo": {
      const volume = closest(VOLUME_OPTIONS, params.volume);
      const slot = closest(SLOT_OPTIONS, params.slot);
      return w("Book a demo", [
        { type: "show", view: "demo_form", say: "Here's the demo form. I'll go field by field; you can type or just tell me." },
        { type: "request_input", target: "demo-name", say: params.name ? `Your name: shall I put ${params.name}?` : "First, your full name?", suggestedValue: params.name },
        { type: "request_input", target: "demo-email", say: params.email ? `Shall I use ${params.email}?` : "Your work email, so the team can reply.", suggestedValue: params.email },
        { type: "request_input", target: "demo-company", say: params.company ? `Company: ${params.company}, right?` : "Which company are you with?", suggestedValue: params.company },
        { type: "request_input", target: "demo-volume", say: volume ? `About ${volume} shipments a month?` : "Roughly how many shipments a month? Pick a range.", suggestedValue: volume },
        { type: "request_input", target: "demo-slot", say: slot ? `${slot} works?` : "When suits you for a 30 minute call?", suggestedValue: slot },
        { type: "stop_before_signing", target: "demo-submit", say: "All set! Check it over, then press Request demo yourself. I never send anything for you." },
      ]);
    }
    case "explain_intelligence":
      return w("Freight Intelligence", [
        { type: "point", target: "product-intelligence", say: "Freight Intelligence reads rate sheets, emails, PDFs and carrier portals, and turns them into one clean rate library." },
        { type: "point", target: "feature-rates", say: "Rates: FCL, LCL, NAC, FAK and spot, all searchable in one place." },
        { type: "point", target: "feature-quotes", say: "Quotes: built in seconds, with your margin visible on every line." },
        { type: "point", target: "feature-shipments", say: "Shipments: bookings become orders automatically, and profit is tracked per shipment." },
      ]);
    case "explain_settlement":
      return w("Freight Settlement", [
        { type: "point", target: "product-settlement", say: "Freight Settlement audits every carrier invoice against your contracted rates, surcharges and terms." },
        { type: "point", target: "tab-settlement", say: "If a carrier bills 6,150 dollars on a 5,900 dollar contract, Janus flags the 250 dollar gap before you pay." },
        { type: "call_tool", tool: "detect_money_leakage", args: {}, say: "On your live freight data, I found {{result.count}} shipments over budget, leaking {{result.total}} in total." },
      ]);
    case "explain_finance":
      return w("Freight Finance", [
        { type: "point", target: "product-finance", say: "Freight Finance moves money faster: near-instant settlement, cheaper than bank wires." },
        { type: "call_tool", tool: "get_financial_health", args: {}, say: "Right now there are {{result.count}} unpaid invoices worth {{result.total}}. That's cash stuck waiting." },
        { type: "point", target: "tab-finance", say: "Janus can advance most of that today as working capital, so you don't wait 60 days to get paid." },
      ]);
    case "show_integrations":
      return w("Integrations", [
        { type: "point", target: "integrations", say: "Janus plugs into CargoWise, Descartes, SAP, Xero, HubSpot and more." },
        { type: "point", target: "nav-integrations", say: "It reads documents straight from Gmail and Outlook, and pulls spot rates from Maersk, MSC, CMA CGM and others." },
      ]);
    case "form_help":
      return w("How to fill the demo form", [
        { type: "show", view: "demo_form", say: "Here's the demo form. Let me show you each box." },
        { type: "point", target: "demo-name", say: "First box: type your full name here." },
        { type: "point", target: "demo-email", say: "Then your work email, here. That's where the team replies." },
        { type: "point", target: "demo-company", say: "Next, your company name goes in this box." },
        { type: "point", target: "demo-volume", say: "Here, pick roughly how many shipments you move a month." },
        { type: "point", target: "demo-slot", say: "And here, choose a time that suits you." },
        { type: "stop_before_signing", target: "demo-submit", say: "Last, press Request demo yourself. Or say book a demo, and I'll fill it in with you." },
      ]);
    case "live_freight_health":
      return w("Live freight health", [
        { type: "show", view: "freight_dashboard", say: "Here's your live freight back office, read through the freight MCP." },
      ]);
  }
}
