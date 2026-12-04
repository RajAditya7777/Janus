import type { Step, Workflow } from "./actions";
import { PAGES, type PageId } from "./registry";

/**
 * Hand-authored journeys. Every step points at real content of the cloned janus.solutions pages,
 * or opens the site's own booking calendar. The pet never opens pages or panels of its own.
 */

export const WORKFLOW_IDS = [
  "how_it_works",
  "book_demo",
  "janus_tour",
  "explain_intelligence",
  "explain_settlement",
  "explain_finance",
  "show_integrations",
  "doctrine_tour",
  "investors_tour",
  "go_to_page",
  "platform_tour",
  "custom_form_help",
  "live_freight_health",
] as const;
export type WorkflowId = (typeof WORKFLOW_IDS)[number];

export interface WorkflowParams {
  /** go_to_page: where to go. */
  page?: PageId;
  /** book_demo: the visitor already opened the calendar themselves. */
  calendarOpen?: boolean;
  name?: string;
  email?: string;
  company?: string;
}

export function buildWorkflow(id: WorkflowId, params: WorkflowParams = {}): Workflow {
  const w = (title: string, steps: Step[]): Workflow => ({ id, title, steps });
  switch (id) {
    case "how_it_works":
      return w("How Janus works", [
        { type: "navigate_to_page", page: "platform" },
        { type: "point", target: "platform-process", say: "This is how Janus works: one flow from the order to cash in the bank. Let me walk you through it." },
        { type: "point", target: "proc-order", say: "It starts with the order from your customer." },
        { type: "point", target: "proc-rates", say: "Rate management: carrier rates from emails, PDFs and portals land in one clean place." },
        { type: "point", target: "proc-quoting", say: "Quoting: you quote from those rates, with your margin visible on every line." },
        { type: "point", target: "proc-profit", say: "Shipment profitability: buy and sell rates meet, so you see the profit of every shipment." },
        { type: "point", target: "proc-invoice", say: "Invoice generation: invoices go out, and carrier invoices are checked against what was agreed." },
        { type: "point", target: "proc-payment", say: "Payment: money settles globally, fast and cheaper than bank rails." },
        { type: "point", target: "proc-capital", say: "And working capital: unpaid invoices turn into cash today, instead of in sixty days." },
      ]);
    case "book_demo":
      return w("Book a demo", [
        ...(params.calendarOpen ? [] : [{ type: "show", view: "booking", say: "Here's the Janus booking calendar, the same one the demo buttons open." } as Step]),
        { type: "point", target: "cal-profile", say: "It's a 15 minute video call with Newton Davis, one of the co-founders." },
        { type: "point", target: "cal-days", say: "First, pick a day here. The highlighted dates have free slots." },
        { type: "wait_for_event", event: "cal_form", target: "cal-times", say: "Then click a time on the right. I'll wait." },
        { type: "point", target: "cal-name", say: params.name ? `Type your name here: ${params.name}.` : "Now type your name in this box." },
        { type: "point", target: "cal-email", say: params.email ? `Then your email, ${params.email}, here.` : "Then your email address here. The invite goes there." },
        { type: "point", target: "cal-notes", say: "Add a note if you like, for example your lanes or what you want to see." },
        { type: "stop_before_signing", target: "cal-confirm", say: "When it all looks right, press Confirm yourself. I never book for you." },
      ]);
    case "janus_tour":
      // The whole home page, top to bottom: it scrolls down one part at a time.
      return w("The home page", [
        { type: "navigate_to_page", page: "home" },
        { type: "point", target: "hero", say: "Janus is the financial operating system for global freight. Goods move, and Janus makes the money move just as fast." },
        { type: "point", target: "product-intelligence", say: "Down here are the three products. Freight Intelligence turns scattered carrier data into rates and accurate quotes." },
        { type: "point", target: "product-settlement", say: "Freight Settlement audits every invoice before anything is paid." },
        { type: "point", target: "product-finance", say: "And Freight Finance moves money faster and unlocks cash tied up in open invoices." },
        { type: "point", target: "order-to-cash", say: "Further down: every shipment runs order, Janus, cash. Janus sits in the middle and removes the manual work." },
        { type: "point", target: "feature-rates", say: "Here are the features. Rates from emails, PDFs and portals, all in one place." },
        { type: "point", target: "feature-quotes", say: "Quotes with your margin visible on every line." },
        { type: "point", target: "feature-shipments", say: "And shipments entered automatically from carrier bookings." },
        { type: "point", target: "integrations", say: "Below that, the systems and carriers Janus plugs into." },
        { type: "point", target: "cta-schedule-demo", say: "And at the bottom, you can book a demo with the team. Just ask me and I'll help." },
      ]);
    case "explain_intelligence":
      return w("Freight Intelligence", [
        { type: "navigate_to_page", page: "platform" },
        { type: "point", target: "platform-intelligence", say: "Freight Intelligence turns scattered rate data into profitable shipments." },
        { type: "point", target: "intelligence-benefits", say: "Better conversion, protected margins, and no more manual rate work." },
        { type: "point", target: "pf-rates", say: "Rates: FCL, LCL, NAC, FAK and spot rates, pulled from emails, PDFs, Excel and freight platforms." },
        { type: "point", target: "pf-quotes", say: "Quotes come with full margin visibility, so you answer RFQs faster." },
        { type: "point", target: "pf-shipments", say: "Shipments: bookings become orders automatically, synced with your TMS." },
      ]);
    case "explain_settlement":
      return w("Freight Settlement", [
        { type: "navigate_to_page", page: "platform" },
        { type: "point", target: "platform-settlement", say: "Freight Settlement controls freight spend with automated invoice audits." },
        { type: "point", target: "settlement-benefits", say: "Fewer billing errors, no revenue leakage, and faster disputes." },
        { type: "point", target: "pf-invoices", say: "Every incoming invoice is matched against rate confirmations, surcharges and agreements." },
      ]);
    case "explain_finance":
      return w("Freight Finance", [
        { type: "navigate_to_page", page: "platform" },
        { type: "point", target: "platform-finance", say: "Freight Finance moves money as efficiently as you move freight." },
        { type: "point", target: "finance-benefits", say: "Pay faster, access credit, and release cargo faster." },
        { type: "point", target: "pf-payments", say: "Payments settle near-instantly, at lower cost than traditional rails." },
        { type: "point", target: "pf-capital", say: "Working capital: open receivables become cash right away." },
      ]);
    case "show_integrations":
      return w("Integrations", [
        { type: "navigate_to_page", page: "integrations" },
        { type: "point", target: "integrations-hero", say: "This is Integrations: Janus works with the tools you already use." },
        { type: "point", target: "int-systems", say: "First, systems: your TMS and core tools, like CargoWise, SAP, Xero and HubSpot." },
        { type: "point", target: "int-documents", say: "Next, documents: invoices, manifests and bills of lading, straight from Outlook, Gmail, PDFs and Excel." },
        { type: "point", target: "int-carriers", say: "Then carriers: spot rates and live shipment events from Maersk, MSC, CMA CGM and others." },
        { type: "point", target: "int-faq", say: "Down here are the common questions." },
        { type: "point", target: "faq-1", say: "No, Janus doesn't replace your TMS. It works alongside it." },
        { type: "point", target: "faq-4", say: "And many parts work out of the box; deeper integrations take a little longer." },
      ]);
    case "doctrine_tour":
      return w("The Janus doctrine", [
        { type: "navigate_to_page", page: "doctrine" },
        { type: "point", target: "doctrine-hero", say: "This is the doctrine: why Janus exists. Janus wants to be the guardian of global trade." },
        { type: "point", target: "doctrine-north-star", say: "The north star: move freight and money globally, without borders." },
        { type: "point", target: "doctrine-mission", say: "The mission: make every shipment profitable for freight forwarders." },
        { type: "point", target: "doctrine-origin", say: "The origin: trade's financial rails lag behind the goods, and Janus was built to fix that." },
        { type: "point", target: "doctrine-convictions", say: "Their convictions: finance belongs inside operations, and cash should move as fast as verified information." },
        { type: "point", target: "doctrine-method", say: "The method: built for operators, with Intelligence, Settlement and Finance on one platform." },
        { type: "point", target: "doctrine-builders", say: "And the builders, the three co-founders." },
        { type: "point", target: "founder-1", say: "Philipp Tessmann runs growth and operations. He's a freight operator himself." },
        { type: "point", target: "founder-2", say: "Newton Davis leads product and finance, with a venture capital and private equity background." },
        { type: "point", target: "founder-3", say: "And Tammo Depping leads technology, a seasoned software architect." },
      ]);
    case "go_to_page": {
      // "Take me to…": the pup taps the page's link, then says in two sentences what is there.
      const page = params.page ?? "home";
      return w(`Go to ${PAGES[page].title}`, [{ type: "navigate_to_page", page, say: PAGE_BRIEFS[page] }]);
    }
    case "investors_tour":
      return w("For investors", [
        { type: "navigate_to_page", page: "investors" },
        { type: "point", target: "investors-hero", say: "This is For Investors. Global trade finance is slow and expensive, and Janus sees that as the opportunity." },
        { type: "point", target: "investors-memo-card", say: "Here's the investment memo, on how Janus is changing freight financing." },
        { type: "point", target: "investors-opportunity", say: "Scrolling down: investors get exposure to trade finance." },
        { type: "point", target: "investors-point-1", say: "Risk is priced from real invoice data, shipment flows and payment history." },
        { type: "point", target: "investors-point-2", say: "You see balances, status, geographic concentration and realised returns." },
        { type: "point", target: "investors-point-3", say: "With defined tenors, predictable repayment and diversified exposure." },
        { type: "point", target: "investors-memo", say: "And at the bottom, you can request the full investment memo." },
      ]);
    case "platform_tour":
      return w("The Platform page", [
        { type: "navigate_to_page", page: "platform" },
        { type: "point", target: "platform-hero", say: "This is the Platform page: pricing, operations, invoicing and finance in one place." },
        { type: "point", target: "platform-process", say: "Scrolling down: the whole cycle from order to cash, with the money visible at every step." },
        { type: "point", target: "process-diagram", say: "Seven steps: order, rates, quoting, profitability, invoicing, payment and working capital." },
        { type: "point", target: "platform-intelligence", say: "Next, Freight Intelligence turns scattered rate data into profitable shipments." },
        { type: "point", target: "pf-rates", say: "All your rates in one place, pulled from emails, PDFs and portals." },
        { type: "point", target: "pf-quotes", say: "Quotes with your margin visible, so you answer requests faster." },
        { type: "point", target: "platform-settlement", say: "Further down, Freight Settlement controls your freight spend." },
        { type: "point", target: "pf-invoices", say: "Every incoming invoice is checked against what was agreed." },
        { type: "point", target: "platform-finance", say: "Then Freight Finance moves money as efficiently as you move freight." },
        { type: "point", target: "pf-payments", say: "Payments settle near-instantly and cost less." },
        { type: "point", target: "pf-capital", say: "And open invoices turn into cash right away." },
        { type: "point", target: "platform-custom", say: "At the bottom, Janus builds custom automation for a few forwarders. Ask me and I'll help you fill this form." },
      ]);
    case "custom_form_help":
      return w("Custom development form", [
        { type: "navigate_to_page", page: "platform" },
        { type: "point", target: "platform-custom", say: "This is the custom development form. Janus builds bespoke automation for a few forwarders each year." },
        { type: "request_input", target: "cf-name", say: params.name ? `Your full name goes here. Shall I put ${params.name}?` : "First box: type your full name here.", suggestedValue: params.name },
        { type: "request_input", target: "cf-email", say: params.email ? `Your email here. Use ${params.email}?` : "Next, your email address here.", suggestedValue: params.email },
        { type: "point", target: "cf-title", say: "Your job title goes here. It's optional." },
        { type: "point", target: "cf-company", say: params.company ? `Your company, ${params.company}, goes here.` : "Your company name goes here." },
        { type: "point", target: "cf-message", say: "Here, describe your freight operations and the problems you'd like to solve." },
        { type: "point", target: "cf-consent", say: "Tick this if you'd like product updates. Totally your call." },
        { type: "stop_before_signing", target: "cf-submit", say: "When you're ready, press Submit yourself." },
      ]);
    case "live_freight_health":
      return w("Your freight numbers", [
        { type: "call_tool", tool: "get_financial_health", args: {}, say: "You have {{result.count}} unpaid invoices worth {{result.total}}. That's cash waiting to be unlocked." },
        { type: "call_tool", tool: "detect_money_leakage", args: {}, say: "And {{result.count}} shipments cost more than planned, {{result.total}} in total. Freight Settlement catches exactly that." },
      ]);
  }
}

/** What the pup says on arriving at a page: short, never the whole page. */
export const PAGE_BRIEFS: Record<PageId, string> = {
  home: "Here's the home page: what Janus is, its three products and how the money moves. Ask me for the tour any time.",
  platform: "This is the Platform page: the order-to-cash flow, the three products in detail, and the custom development form. Say explain the platform page for a walkthrough.",
  integrations: "Here's Integrations: the systems, documents and carriers Janus connects to, plus an FAQ. Say explain integrations and I'll show you around.",
  doctrine: "This is the Doctrine: why Janus exists, what it believes, and the founders. Say explain the doctrine for the full story.",
  investors: "Here's For Investors: trade finance exposure backed by real invoice and shipment data, and the investment memo. Say explain the investors page for a walkthrough.",
  terms: "These are the terms for using Janus's website and services.",
  privacy: "This is the privacy policy: how Janus handles personal data.",
  imprint: "This is the imprint, with Janus Technologies' legal details in Hamburg.",
};
