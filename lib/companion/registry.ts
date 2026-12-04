/**
 * The page & element registry: the companion's map of the Janus site, and its security boundary.
 * The LLM can only refer to ids listed here; the guide engine resolves an id to the DOM through
 * `[data-companion="<id>"]`, never through selectors the model invents. Every element below is real
 * content of the cloned janus.solutions pages: the pet guides inside the site, it opens no pages of its own.
 */

export const PET_NAME = "Jano";

export const PAGES = {
  home: { path: "/", title: "Home", summary: "Janus, the Financial OS for Global Freight: Freight Intelligence, Freight Settlement and Freight Finance, from order to cash." },
  platform: { path: "/platform", title: "Platform", summary: "How Janus works: the order-to-cash flow, the three products in detail, and the custom development form." },
  integrations: { path: "/integrations", title: "Integrations", summary: "The TMS and core systems, document sources and ocean carriers Janus connects to, plus FAQs." },
  doctrine: { path: "/doctrine", title: "Doctrine", summary: "Why Janus exists: north star, mission, origin, convictions, method and the founders." },
  investors: { path: "/investors", title: "For Investors", summary: "Trade finance exposure backed by invoice and shipment data, and the investment memo." },
  terms: { path: "/terms", title: "Terms & Conditions", summary: "The terms for using Janus's website and services." },
  privacy: { path: "/privacy", title: "Privacy Policy", summary: "How Janus handles personal data." },
  imprint: { path: "/imprint", title: "Imprint", summary: "Legal details of Janus Technologies GmbH, Hamburg." },
} as const;

export type PageId = keyof typeof PAGES;
export const PAGE_IDS = Object.keys(PAGES) as PageId[];

export type ElementKind = "nav" | "button" | "input" | "select" | "display" | "section";

/** Validation rules the guide can check without the LLM. */
export type ValidationRule = "non-empty" | "person-name" | "email" | "company";

export interface ElementSpec {
  page: PageId | "global";
  kind: ElementKind;
  label: string;
  /** What the companion says when asked "what is this?". */
  description: string;
  validation?: ValidationRule;
  /** Controls that submit or move anything. The engine never clicks or fills these. */
  sensitive?: boolean;
  /** Inputs the companion may fill, only after the user says yes. */
  fillable?: boolean;
}

export const ELEMENTS = {
  // ── Navigation (every page) ──
  "nav-logo": { page: "global", kind: "nav", label: "Janus logo", description: "Back to the Janus home page." },
  "nav-platform": { page: "global", kind: "nav", label: "Platform", description: "The Platform page: how Janus works from order to cash, and each product in detail." },
  "nav-integrations": { page: "global", kind: "nav", label: "Integrations", description: "Integrations: the systems, documents and carriers Janus connects to." },
  "nav-doctrine": { page: "global", kind: "nav", label: "Doctrine", description: "The Doctrine: why Janus exists and who builds it." },
  "nav-investors": { page: "global", kind: "nav", label: "For Investors", description: "For Investors: exposure to trade finance and the investment memo." },
  "nav-menu": { page: "global", kind: "button", label: "Menu", description: "Opens the site menu with links to every page." },
  "nav-platform-m": { page: "global", kind: "nav", label: "Platform (menu)", description: "The Platform page, from the site menu." },
  "nav-integrations-m": { page: "global", kind: "nav", label: "Integrations (menu)", description: "The Integrations page, from the site menu." },
  "nav-doctrine-m": { page: "global", kind: "nav", label: "Doctrine (menu)", description: "The Doctrine page, from the site menu." },
  "nav-investors-m": { page: "global", kind: "nav", label: "For Investors (menu)", description: "The For Investors page, from the site menu." },
  "nav-schedule-demo": { page: "global", kind: "button", label: "Schedule a Demo", description: "Opens the Janus booking calendar to schedule a demo call." },
  "cta-schedule-demo": { page: "global", kind: "button", label: "Schedule Demo", description: "Opens the Janus booking calendar." },

  // ── Booking calendar (Cal.com, opens over any page) ──
  "cal-booking": { page: "global", kind: "section", label: "Booking calendar", description: "The Janus demo calendar: pick a day, then a time, then enter your details." },
  "cal-profile": { page: "global", kind: "display", label: "Meeting details", description: "A 15 minute video call with Newton Davis, co-founder of Janus." },
  "cal-days": { page: "global", kind: "section", label: "Available days", description: "The highlighted days have free slots. Pick one." },
  "cal-date-cell": { page: "global", kind: "button", label: "The chosen day", description: "The day you picked in the calendar." },
  "cal-next-month": { page: "global", kind: "button", label: "Next month", description: "Shows the next month of the calendar." },
  "cal-times": { page: "global", kind: "section", label: "Times", description: "The free times on the day you picked." },
  "cal-name": { page: "global", kind: "input", label: "Your name", description: "Your full name for the booking." },
  "cal-email": { page: "global", kind: "input", label: "Email address", description: "Where the calendar invite will be sent." },
  "cal-notes": { page: "global", kind: "input", label: "Additional notes", description: "Optional: anything that helps the team prepare." },
  "cal-confirm": { page: "global", kind: "button", label: "Confirm", description: "Books the call. Only you can press this.", sensitive: true },

  // ── Home ──
  hero: { page: "home", kind: "section", label: "Hero", description: "Janus is the Financial OS for global freight: freight intelligence, settlement and finance for forwarders and carriers." },
  "hero-see-how": { page: "home", kind: "button", label: "See How It Works", description: "Goes to the Platform page." },
  "hero-speak-team": { page: "home", kind: "button", label: "Speak with our team", description: "Opens the booking calendar to talk to the Janus team." },
  "product-intelligence": { page: "home", kind: "section", label: "Freight Intelligence", description: "Turns scattered carrier data into structured rates and accurate quotes." },
  "product-settlement": { page: "home", kind: "section", label: "Freight Settlement", description: "Audits invoices against contracted rates, surcharges and terms before anything is paid." },
  "product-finance": { page: "home", kind: "section", label: "Freight Finance", description: "Moves money faster and unlocks cash tied up in open freight invoices." },
  "customers-learn-more": { page: "home", kind: "button", label: "Learn More", description: "Goes to the Platform page." },
  "order-to-cash": { page: "home", kind: "section", label: "Order, Janus, Cash", description: "Every shipment runs Order, Janus, Cash: Janus sits between the order and the cash." },
  "tab-intelligence": { page: "home", kind: "button", label: "Freight Intelligence tab", description: "The Freight Intelligence features: rates, quotes and shipments." },
  "tab-settlement": { page: "home", kind: "button", label: "Freight Settlement tab", description: "The Freight Settlement features." },
  "tab-finance": { page: "home", kind: "button", label: "Freight Finance tab", description: "The Freight Finance features." },
  "feature-rates": { page: "home", kind: "section", label: "Rates", description: "FCL, LCL, NAC, FAK and spot rates extracted from emails, PDFs, Excel and carrier portals." },
  "feature-quotes": { page: "home", kind: "section", label: "Quotes", description: "Accurate quotes with full margin visibility." },
  "feature-shipments": { page: "home", kind: "section", label: "Shipments", description: "Order entry automated from carrier bookings and shipping advices." },
  integrations: { page: "home", kind: "section", label: "Integrations strip", description: "Some of the systems and carriers Janus connects to." },

  // ── Platform ──
  "platform-hero": { page: "platform", kind: "section", label: "Platform", description: "Janus brings pricing, operations, invoicing and finance into one system." },
  "platform-how-it-works": { page: "platform", kind: "button", label: "How It Works", description: "Jumps to the order-to-cash diagram." },
  "platform-process": { page: "platform", kind: "section", label: "Financial clarity", description: "The order-to-cash cycle, with financial status visible at shipment level." },
  "process-diagram": { page: "platform", kind: "section", label: "Order-to-cash diagram", description: "Seven steps from order to working capital." },
  "proc-order": { page: "platform", kind: "display", label: "Order", description: "It starts with the customer's order." },
  "proc-rates": { page: "platform", kind: "display", label: "Rate Management", description: "Carrier rates from emails, PDFs and portals, structured in one place." },
  "proc-quoting": { page: "platform", kind: "display", label: "Quoting", description: "Quotes built from those rates, with the margin visible." },
  "proc-profit": { page: "platform", kind: "display", label: "Shipment Profitability", description: "Buy and sell rates meet: profit tracked per shipment." },
  "proc-invoice": { page: "platform", kind: "display", label: "Invoice Generation", description: "Invoices generated and checked against what was agreed." },
  "proc-payment": { page: "platform", kind: "display", label: "Payment", description: "Payments settled globally, fast and cheaply." },
  "proc-capital": { page: "platform", kind: "display", label: "Working Capital", description: "Open receivables turned into cash today." },
  "platform-intelligence": { page: "platform", kind: "section", label: "Freight Intelligence", description: "Turn scattered rate data into profitable shipments." },
  "intelligence-benefits": { page: "platform", kind: "display", label: "Intelligence benefits", description: "Improve conversion rates, protect margins, eliminate manual work." },
  "pf-rates": { page: "platform", kind: "display", label: "Rates", description: "Centralized FCL, LCL, NAC, FAK and spot rates, extracted from any source." },
  "pf-quotes": { page: "platform", kind: "display", label: "Quotes", description: "Quotes with full margin visibility and faster RFQ responses." },
  "pf-shipments": { page: "platform", kind: "display", label: "Shipments", description: "Order entry automated and synced with your TMS." },
  "platform-settlement": { page: "platform", kind: "section", label: "Freight Settlement", description: "Control freight spend with automated invoice audits." },
  "settlement-benefits": { page: "platform", kind: "display", label: "Settlement benefits", description: "Reduce billing errors, prevent revenue leakage, resolve disputes faster." },
  "pf-invoices": { page: "platform", kind: "display", label: "Invoices", description: "Incoming invoices audited automatically against rate confirmations and agreements." },
  "platform-finance": { page: "platform", kind: "section", label: "Freight Finance", description: "Move money as efficiently as you move freight." },
  "finance-benefits": { page: "platform", kind: "display", label: "Finance benefits", description: "Pay faster, access credit, release cargo faster." },
  "pf-payments": { page: "platform", kind: "display", label: "Payments", description: "Global payments with near-instant settlement and lower costs." },
  "pf-capital": { page: "platform", kind: "display", label: "Working Capital", description: "Open receivables converted into immediate liquidity." },
  "platform-custom": { page: "platform", kind: "section", label: "Custom development", description: "Janus builds bespoke automation for a limited number of forwarders a year." },
  "cf-form": { page: "platform", kind: "section", label: "Custom development form", description: "Tell Janus about your freight operations." },
  "cf-name": { page: "platform", kind: "input", label: "Full Name", description: "Your full name.", validation: "person-name", fillable: true },
  "cf-email": { page: "platform", kind: "input", label: "Email Address", description: "Your work email.", validation: "email", fillable: true },
  "cf-title": { page: "platform", kind: "input", label: "Job Title", description: "Your role (optional).", fillable: true },
  "cf-company": { page: "platform", kind: "input", label: "Company Name", description: "Your company (optional).", validation: "company", fillable: true },
  "cf-message": { page: "platform", kind: "input", label: "Message", description: "Your freight operations and the challenges to solve (optional).", fillable: true },
  "cf-consent": { page: "platform", kind: "input", label: "Product updates", description: "Tick to receive product updates from Janus. Your choice." },
  "cf-submit": { page: "platform", kind: "button", label: "Submit", description: "Sends the form. Only you can press this.", sensitive: true },

  // ── Integrations ──
  "integrations-hero": { page: "integrations", kind: "section", label: "Unified Infrastructure", description: "Janus integrates with the tools you already use." },
  "int-systems": { page: "integrations", kind: "section", label: "Systems", description: "TMS and core systems: Descartes, Xero, HubSpot, Cargosoft, CargoWise, SAP, Logistaas." },
  "int-documents": { page: "integrations", kind: "section", label: "Documents", description: "Every freight document from Outlook, Gmail, XML, images, Excel and PDF." },
  "int-carriers": { page: "integrations", kind: "section", label: "Carriers", description: "Ocean carriers for spot rates and live shipment events: ZIM, Evergreen, Cosco, MSC, Maersk and more." },
  "logo-cargowise": { page: "integrations", kind: "display", label: "Cargowise", description: "Janus syncs with CargoWise." },
  "logo-sap": { page: "integrations", kind: "display", label: "SAP", description: "Janus syncs with SAP." },
  "logo-maersk": { page: "integrations", kind: "display", label: "Maersk", description: "Spot rates and shipment events from Maersk." },
  "logo-msc": { page: "integrations", kind: "display", label: "MSC", description: "Spot rates and shipment events from MSC." },
  "logo-gmail": { page: "integrations", kind: "display", label: "Gmail", description: "Documents read straight from Gmail." },
  "logo-outlook": { page: "integrations", kind: "display", label: "Outlook", description: "Documents read straight from Outlook." },
  "int-faq": { page: "integrations", kind: "section", label: "FAQ", description: "Frequently asked questions." },
  "faq-1": { page: "integrations", kind: "section", label: "Does Janus replace my TMS?", description: "No. Janus works alongside your TMS." },
  "faq-2": { page: "integrations", kind: "section", label: "Which TMSs does Janus support?", description: "Any TMS; custom connectors are built on request." },
  "faq-3": { page: "integrations", kind: "section", label: "Agent and co-loader rates?", description: "Yes, carrier, agent and co-loader pricing." },
  "faq-4": { page: "integrations", kind: "section", label: "How long to get started?", description: "Many parts work out of the box; deeper integrations take longer." },
  "faq-5": { page: "integrations", kind: "section", label: "Why a limited number of forwarders?", description: "Custom automation is tailored to a few forwarders a year." },

  // ── Doctrine ──
  "doctrine-hero": { page: "doctrine", kind: "section", label: "The Guardian of Global Trade", description: "Synchronizing goods, money and information." },
  "doctrine-toc": { page: "doctrine", kind: "nav", label: "Contents", description: "Jump to any part of the doctrine." },
  "doctrine-north-star": { page: "doctrine", kind: "section", label: "Our North Star", description: "Move freight and money globally, without borders." },
  "doctrine-mission": { page: "doctrine", kind: "section", label: "Our Mission", description: "Make every shipment profitable for freight forwarders." },
  "doctrine-origin": { page: "doctrine", kind: "section", label: "Our Origin", description: "Trade's financial rails lag the goods. Not another TMS, not another lender." },
  "doctrine-convictions": { page: "doctrine", kind: "section", label: "Our Convictions", description: "Finance inside operations, capital at the speed of verified information, cash cycles matching physical cycles, global systems." },
  "doctrine-method": { page: "doctrine", kind: "section", label: "Our Method", description: "Built for operators: Intelligence, Settlement and Finance on verified data." },
  "doctrine-builders": { page: "doctrine", kind: "section", label: "The Builders", description: "The three co-founders." },
  "founder-1": { page: "doctrine", kind: "display", label: "Philipp Tessmann", description: "Co-founder, growth and operations. A freight operator." },
  "founder-2": { page: "doctrine", kind: "display", label: "Newton Davis", description: "Co-founder, product and finance. VC and private equity background." },
  "founder-3": { page: "doctrine", kind: "display", label: "Tammo Depping", description: "Co-founder, technology. A seasoned software architect." },

  // ── Investors ──
  "investors-hero": { page: "investors", kind: "section", label: "For Investors", description: "Global trade finance is slow and costly, and ready for disruption." },
  "investors-memo-card": { page: "investors", kind: "display", label: "Investment Memo", description: "How Janus is changing freight financing." },
  "investors-memo-button": { page: "investors", kind: "button", label: "Investment Memo", description: "The investment memo." },
  "investors-learn-more": { page: "investors", kind: "button", label: "Learn More", description: "Goes to the Platform page." },
  "investors-opportunity": { page: "investors", kind: "section", label: "Get exposure to trade finance", description: "Risk priced from invoice data, shipment flows and payment history." },
  "investors-point-1": { page: "investors", kind: "display", label: "Risk pricing", description: "Invoice data, shipment flows and payment history price the risk." },
  "investors-point-2": { page: "investors", kind: "display", label: "Insights", description: "Balance, status, geographic concentration and realized returns of funded invoices." },
  "investors-point-3": { page: "investors", kind: "display", label: "Structure", description: "Defined tenors, predictable repayment, diversified exposure." },
  "investors-memo": { page: "investors", kind: "section", label: "Investment memo", description: "Invest in unlocked profits trapped in logistics operations." },
  "investors-request-memo": { page: "investors", kind: "button", label: "Request Investment Memo", description: "Request the investment memo." },

  // ── Legal ──
  "terms-body": { page: "terms", kind: "section", label: "Terms", description: "The terms and conditions." },
  "privacy-body": { page: "privacy", kind: "section", label: "Privacy Policy", description: "The privacy policy." },
  "imprint-body": { page: "imprint", kind: "section", label: "Imprint", description: "Janus Technologies GmbH, Bahrenfelder Str. 242, 22765 Hamburg. HRB 196297." },
} as const satisfies Record<string, ElementSpec>;

export type ElementId = keyof typeof ELEMENTS;
export const ELEMENT_IDS = Object.keys(ELEMENTS) as ElementId[];

export function getElement(id: string): (ElementSpec & { id: ElementId }) | null {
  return id in ELEMENTS ? { id: id as ElementId, ...(ELEMENTS as Record<string, ElementSpec>)[id]! } : null;
}

export function pageForPath(pathname: string): PageId {
  return PAGE_IDS.find((p) => PAGES[p].path === pathname) ?? "home";
}

export function elementsOnPage(page: PageId) {
  return ELEMENT_IDS.filter((id) => {
    const el: ElementSpec = ELEMENTS[id];
    return el.page === page || el.page === "global";
  });
}

// ───────── validation (pure, shared by forms, guide engine and tests) ─────────

export function validate(rule: ValidationRule, value: string): string | null {
  const v = value.trim();
  switch (rule) {
    case "non-empty":
      return v ? null : "Required.";
    case "person-name":
      return v.length >= 2 && v.length <= 60 && /^[\p{L} .'-]+$/u.test(v) ? null : "Your name, 2 to 60 letters.";
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120 ? null : "That doesn't look like an email yet.";
    case "company":
      return v.length >= 2 && v.length <= 80 ? null : "Your company name.";
  }
}
