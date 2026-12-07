/**
 * What the pet knows about Janus. Paraphrased from janus.solutions (home, platform, integrations,
 * doctrine, investors, privacy and imprint pages). Facts only: no pricing, funding or traction
 * figures exist on the site, so the pet must not invent them.
 */
export const JANUS_KNOWLEDGE = `
JANUS FACTS (answer only from these, the live freight data, and the visible page):
- Janus is "The Financial OS for Global Freight". Tagline: Move Goods & Money, Faster. It bridges freight intelligence, settlement and finance for freight forwarders (primary customers) and carriers.
- Positioning: not another TMS and not another lender. It works alongside the forwarder's existing TMS.
- Mission: make every shipment profitable for forwarders through unified operations and payments. North star: move freight and money globally, without borders.
- Three products:
  1. Freight Intelligence: turns scattered carrier data into structured rates and accurate quotes. Central access to FCL, LCL, NAC, FAK and spot rates. Extracts rates and surcharges from emails, PDFs, images, Excel and freight platforms. Quotes with full margin visibility. Automates order entry from carrier bookings and shipping advices.
  2. Freight Settlement: automatically audits incoming carrier invoices against rate confirmations, surcharges and agreements before anything is paid or sent. Flags discrepancies, reconciles charges across carriers and agents, tracks payables in one place. Example: contract says $5,900, carrier bills $6,150, Janus flags the $250 before it is paid.
  3. Freight Finance: global payments with near-instant settlement, cheaper than traditional banking rails. Turns open receivables (unpaid customer invoices) into working capital, so forwarders do not wait 30 to 90 days for cash.
- Order to cash flow: Order, Rate management, Quoting, Shipment profitability, Invoice generation, Payment, Working capital. Profit is tracked per shipment. Data is cross-referenced to remove overcharges and disputes.
- Integrations: TMS and business systems CargoWise, Descartes, Cargosoft, SAP, Xero, HubSpot, Logistaas. Documents from Outlook, Gmail, PDF, Excel, XML, images and APIs (packing lists, commercial and carrier invoices, debit notes, manifests, HBLs/MBLs, PODs). Ocean carriers for spot rates and events: Maersk, MSC, CMA CGM, COSCO, Evergreen, Hapag-Lloyd, ONE, HMM, Yang Ming, ZIM. Custom connectors on request; it can connect to any TMS. Also handles agent and co-loader pricing.
- Custom development: Janus takes a limited number of forwarders per year for bespoke automation (the site shows "15 spots left").
- Doctrine (beliefs): finance belongs inside operations; capital should move at the speed of verified information; cash cycles should match physical cycles; trade demands global systems. Janus started with documents.
- Investors page: offers exposure to trade finance, with risk priced from invoice data, shipment flows and payment history; reporting on funded invoices; defined tenors and predictable repayment. An investment memo can be requested.
- Team (co-founders): Philipp Tessmann (growth and operations, former freight operator), Newton Davis (product and finance, VC and private equity background), Tammo Depping (technology, software architect).
- Company: Janus Technologies GmbH, Hamburg, Germany. Contact hello@janus.solutions. Talks in German and English. Hosting in Germany.
- After you connect (what happens): Janus links to the forwarder's TMS and inbox/documents, then reads carrier rates, quotes, bookings and invoices automatically. It audits each carrier invoice against contracted rates before payment, tracks profit per shipment, and feeds structured data back into the TMS, which stays the system of record. Open receivables can be turned into working capital. Many parts work out of the box; deeper workflow integrations depend on carriers, transport modes and the age of your systems; modules can run independently.
- Fees: the site publishes no transaction fees or pricing. Only say that payments settle near-instantly and cost less than traditional banking rails, and that the team shares exact pricing on a demo call. Never state a percentage or amount.
- Not on the site (say you don't know, offer a demo instead): pricing and transaction fees, funding, customer names, headcount.

FREIGHT DATA: a live freight back office (the user's freight-mcp) can be queried with the tools: financial health (outstanding receivables), money leakage (shipments whose actual cost exceeded the expected cost), shipment stats, receivables (unpaid invoices that trap cash) and financing offers for a receivable. These show what Janus does on real numbers. Financing offers are simulated. You never create financing records or move money.
`.trim();

/** Short answers the offline planner gives without an LLM. */
export const FAQ: { match: RegExp; answer: string; workflow?: string; suggestions?: string[]; curated?: boolean }[] = [
  // Curated answers: used word for word (no model), so common questions always get the same polished reply.
  {
    curated: true,
    match: /\bhow long\b.*\b(start|get started|set ?up|onboard|take|integrat|go live)\b/i,
    answer: "Many parts of Janus work out of the box, so you can start quickly. Deeper workflow setups depend on your carriers, transport modes and how old your systems are, and each module can run on its own. The team can give you a timeline on a demo call.",
    suggestions: ["Book a demo", "Which TMSs work?"],
  },
  {
    curated: true,
    match: /\b(what happens|what (do|will) (i|we) get|what'?s next|what then)\b.*\b(connect|onboard|integrat|sign ?up|join|link|set ?up)\b|\b(after|once|when)\b.*\b(connect|integrate|link|onboard|sign ?up)\b.*\b(janus|business|tms|company|account|data|freight)\b|\bonboarding\b|\bget(ting)? started\b/i,
    answer: "Once you connect your TMS and inbox, Janus starts reading your carrier rates, quotes and invoices automatically. It audits every carrier invoice before you pay, tracks profit on each shipment, and feeds clean data back into your TMS, which stays your system of record. Many parts work out of the box, and unpaid invoices can be turned into cash.",
    suggestions: ["How long to get started?", "What are the fees?", "Book a demo"],
  },
  {
    curated: true,
    match: /\b(fees?|pric(e|es|ing)|commissions?|subscription|what does (it|janus) cost|how much (does|will|would|is) (it|janus|this|that)\b.*\b(cost|charge)|cost of janus)\b/i,
    answer: "Janus doesn't publish its transaction fees on the site. What I can tell you is that payments settle near-instantly and cost less than traditional banking rails. The team shares exact pricing on a short demo call. Want me to open the booking form?",
    suggestions: ["Book a demo", "How does it work?"],
  },
  {
    curated: true,
    match: /\b(replace|instead of|switch from|get rid of)\b.*\b(my )?tms\b|\bdoes janus replace\b/i,
    answer: "No, Janus works alongside your TMS. It handles the parts most TMS platforms struggle with, like rate ingestion, quoting, invoice audits and payments, then feeds the clean data back into your TMS.",
    suggestions: ["Which TMSs work?", "Book a demo"],
  },
  {
    match: /\b(what (is|does)|explain|tell me about|who are) (janus|this|you guys|the company|this (site|company))\b|\bjanus\b.*\b(do|does)\b/i,
    answer: "Janus is the financial OS for global freight. It turns messy carrier rates into quotes, audits every carrier invoice before you pay, and turns unpaid invoices into cash. Want me to show you how the money moves?",
    suggestions: ["Show me the money flow", "Give me the tour", "Book a demo"],
  },
  {
    match: /\b(intelligence|rates?|quot(e|es|ing)|spot|fcl|lcl)\b/i,
    answer: "Freight Intelligence pulls rates out of emails, PDFs, Excel and carrier portals into one place, so you quote in seconds with your margin visible.",
    workflow: "explain_intelligence",
  },
  {
    match: /\b(settlement|audit|overcharg|discrepan|invoice check|payables?)\b/i,
    answer: "Freight Settlement checks every carrier invoice against your contracted rates and surcharges, and flags overcharges before anything is paid.",
    workflow: "explain_settlement",
  },
  {
    match: /\b(finance|financing|working capital|liquidity|cash flow|factoring|get paid)\b/i,
    answer: "Freight Finance settles payments near-instantly and turns unpaid customer invoices into working capital, so you are not waiting months for cash.",
    workflow: "explain_finance",
  },
  {
    match: /\b(integrat|cargowise|sap|xero|descartes|hubspot|maersk|msc|tms|connect)\b/i,
    answer: "Janus plugs into CargoWise, Descartes, SAP, Xero, HubSpot and more, reads documents from Gmail and Outlook, and pulls spot rates from carriers like Maersk and MSC.",
    workflow: "show_integrations",
  },
  {
    match: /\b(team|founder|who (runs|built|started)|ceo)\b/i,
    answer: "Janus was founded by Philipp Tessmann, a former freight operator, Newton Davis from venture capital and private equity, and Tammo Depping, a software architect. They're based in Hamburg.",
  },
  {
    match: /\b(where|location|based|address|contact|email)\b/i,
    answer: "Janus Technologies is based in Hamburg, Germany. You can reach them at hello at janus dot solutions, or I can open the demo form for you.",
    suggestions: ["Book a demo"],
  },
  {
    match: /\b(investor|invest|memo)\b/i,
    answer: "For investors, Janus offers exposure to trade finance, with risk priced from real invoice and shipment data, and fixed tenors. You can request the investment memo.",
  },
  {
    match: /\b(doctrine|manifesto|mission|why)\b/i,
    answer: "Janus believes finance belongs inside freight operations, and that cash should move as fast as verified shipment data. The goal is to make every shipment profitable.",
  },
];
