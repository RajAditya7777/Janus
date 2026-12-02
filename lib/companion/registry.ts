/**
 * The page & element registry: the companion's map of the Janus site, and its security boundary.
 * The LLM can only refer to ids listed here; the guide engine resolves an id to the DOM through
 * `[data-companion="<id>"]`, never through selectors the model invents.
 */

export const PET_NAME = "Jano";

export const PAGES = {
  home: {
    path: "/",
    title: "Home",
    summary: "Janus, the Financial OS for Global Freight: Freight Intelligence, Freight Settlement and Freight Finance, from order to cash.",
  },
} as const;

export type PageId = keyof typeof PAGES;
export const PAGE_IDS = Object.keys(PAGES) as PageId[];

export type ElementKind = "nav" | "button" | "input" | "select" | "display" | "section";

/** Validation rules the guide can check without the LLM. */
export type ValidationRule = "non-empty" | "person-name" | "email" | "company" | "volume" | "slot";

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
  // Navigation
  "nav-logo": { page: "global", kind: "nav", label: "Janus logo", description: "Back to the top of the Janus home page." },
  "nav-platform": { page: "global", kind: "nav", label: "Platform", description: "The Janus platform: rates and quotes, invoice audits, payments and working capital in one place." },
  "nav-integrations": { page: "global", kind: "nav", label: "Integrations", description: "The systems Janus plugs into: CargoWise, Descartes, SAP, Xero, HubSpot, carriers and your inbox." },
  "nav-doctrine": { page: "global", kind: "nav", label: "Doctrine", description: "Why Janus exists: finance belongs inside freight operations, and cash should move at the speed of verified information." },
  "nav-investors": { page: "global", kind: "nav", label: "For Investors", description: "For investors: exposure to trade finance, priced from invoice data, shipment flows and payment history." },
  "nav-schedule-demo": { page: "global", kind: "button", label: "Schedule a Demo", description: "Opens the demo request form. I can help you fill it in; you send it yourself." },

  // Hero
  hero: { page: "home", kind: "section", label: "Hero", description: "Janus is the Financial OS for global freight: it connects freight intelligence, settlement and finance for forwarders and carriers." },
  "hero-see-how": { page: "home", kind: "button", label: "See How It Works", description: "Jumps to the Platform section, from order to cash." },
  "hero-speak-team": { page: "home", kind: "button", label: "Speak with our team", description: "Talk to the Janus team. I can open the demo form for you." },

  // Products
  "product-intelligence": { page: "home", kind: "section", label: "Freight Intelligence", description: "Freight Intelligence turns rate sheets, emails, PDFs and spot rates into structured rates, so you quote fast with full margin visibility." },
  "product-settlement": { page: "home", kind: "section", label: "Freight Settlement", description: "Freight Settlement audits every carrier invoice against contracted rates, surcharges and terms, and flags overcharges before anything is paid." },
  "product-finance": { page: "home", kind: "section", label: "Freight Finance", description: "Freight Finance settles payments near-instantly and turns open receivables into working capital, so you are not waiting 60 days for cash." },
  "customers-learn-more": { page: "home", kind: "button", label: "Learn More", description: "Jumps to the Platform section." },

  // Order to cash
  "order-to-cash": { page: "home", kind: "section", label: "Order to Cash", description: "Every shipment runs Order, Janus, Cash: Janus sits between the order and the cash and removes the manual work in between." },

  // Platform tabs
  "tab-intelligence": { page: "home", kind: "button", label: "Freight Intelligence tab", description: "Shows the Freight Intelligence features: rates, quotes and shipments." },
  "tab-settlement": { page: "home", kind: "button", label: "Freight Settlement tab", description: "Shows the Freight Settlement features." },
  "tab-finance": { page: "home", kind: "button", label: "Freight Finance tab", description: "Shows the Freight Finance features." },
  "feature-rates": { page: "home", kind: "section", label: "Rates", description: "Rates: FCL, LCL, NAC, FAK and spot rates extracted from emails, PDFs, Excel and carrier portals into one searchable place." },
  "feature-quotes": { page: "home", kind: "section", label: "Quotes", description: "Quotes: build accurate customer quotes in seconds with the margin visible on every line." },
  "feature-shipments": { page: "home", kind: "section", label: "Shipments", description: "Shipments: order entry is automated from carrier bookings and shipping advices, and profit is tracked per shipment." },

  // Integrations & CTA
  integrations: { page: "home", kind: "section", label: "Integrations", description: "Janus connects to CargoWise, Descartes, Cargosoft, SAP, Xero, HubSpot, Logistaas, Gmail, Outlook and the big ocean carriers like Maersk, MSC and CMA CGM." },
  "cta-schedule-demo": { page: "home", kind: "button", label: "Schedule Demo", description: "Opens the demo request form." },

  // Demo request form (a dialog on the home page)
  "demo-form": { page: "home", kind: "section", label: "Demo request form", description: "Tell Janus who you are and when suits you; the team replies to book the call." },
  "demo-name": { page: "home", kind: "input", label: "Full name", description: "Your full name.", validation: "person-name", fillable: true },
  "demo-email": { page: "home", kind: "input", label: "Work email", description: "The email the Janus team should reply to.", validation: "email", fillable: true },
  "demo-company": { page: "home", kind: "input", label: "Company", description: "Your forwarding or carrier company.", validation: "company", fillable: true },
  "demo-volume": { page: "home", kind: "select", label: "Monthly shipments", description: "Roughly how many shipments you move per month.", validation: "volume", fillable: true },
  "demo-slot": { page: "home", kind: "select", label: "Preferred time", description: "When a 30-minute call suits you best.", validation: "slot", fillable: true },
  "demo-submit": { page: "home", kind: "button", label: "Request demo", description: "Sends your request to the Janus team. Only you can press this.", sensitive: true },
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

export const VOLUME_OPTIONS = ["Under 50", "50 to 250", "250 to 1,000", "Over 1,000"] as const;
export const SLOT_OPTIONS = ["This week, morning", "This week, afternoon", "Next week, morning", "Next week, afternoon"] as const;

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
    case "volume":
      return (VOLUME_OPTIONS as readonly string[]).includes(v) ? null : "Pick a shipment range.";
    case "slot":
      return (SLOT_OPTIONS as readonly string[]).includes(v) ? null : "Pick a time.";
  }
}
