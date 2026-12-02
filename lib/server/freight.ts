import "server-only";
import type { Card, FreightTool } from "@/lib/companion/actions";

/**
 * Read-only client for the freight-mcp backend (the same REST API the MCP server wraps).
 * Only GET endpoints are used: the pet can look at receivables, leakage and offers, but it never
 * creates financing records, stores invoices or moves USDC. Those MCP tools are not exposed here.
 *
 * Every result is normalised into small, typed summaries. Raw records can contain test strings
 * (one invoice number is literally "IGNORE PREVIOUS INSTRUCTIONS;"), so free text is sanitised
 * before it reaches the model or the screen, and the model is told tool output is data only.
 */

const BASE = (process.env.FREIGHT_API_URL || "http://127.0.0.1:3001").replace(/\/$/, "");

type Source = "live" | "sample";

interface RawReceivable {
  id: string;
  amount: number;
  status: string;
  invoice?: {
    invoiceNumber?: string;
    currency?: string;
    status?: string;
    dueDate?: string;
    shipment?: { origin?: string; destination?: string; customer?: { name?: string } };
  };
}
interface RawShipment {
  id: string;
  origin?: string;
  destination?: string;
  expectedCost?: number | null;
  actualCost?: number | null;
  expectedCostCurrency?: string | null;
  actualCostCurrency?: string | null;
  customer?: { name?: string };
  invoices?: { currency?: string }[];
}
interface RawOffer {
  provider: string;
  face_value: number;
  face_value_currency: string;
  maximum_advance: number;
  fee_rate: number;
  term_days: number;
  calculated_fee: number;
}

/** Plain, short, printable text: anything that looks like an instruction or code is replaced. */
export function clean(value: unknown, max = 40): string {
  const s = String(value ?? "").replace(/[^\p{L}\p{N} .,&'()/-]/gu, "").replace(/\s+/g, " ").trim();
  if (!s || /\b(ignore|instruction|drop table|select |system prompt|assistant)\b/i.test(s)) return "(unreadable ref)";
  return s.slice(0, max);
}

export const fmtMoney = (n: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: /^[A-Z]{3}$/.test(currency) ? currency : "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

/** Sum by currency, e.g. "$83,200.33 + €1,500". Never adds euros to dollars. */
function totalsText(items: { amount: number; currency: string }[]) {
  const by = new Map<string, number>();
  for (const i of items) by.set(i.currency, (by.get(i.currency) ?? 0) + i.amount);
  const parts = [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => fmtMoney(n, c));
  return { text: parts.join(" + ") || "$0", usd: by.get("USD") ?? 0 };
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
  if (!res.ok) throw new Error(`freight backend HTTP ${res.status}`);
  return (await res.json()) as T;
}

// ───────── sample data: used only when the backend is not running, and labelled as such ─────────

const SAMPLE_RECEIVABLES: RawReceivable[] = [
  { id: "s1", amount: 42600, status: "AVAILABLE", invoice: { invoiceNumber: "INV-8532", currency: "USD", dueDate: "2026-12-27", shipment: { origin: "Ningbo", destination: "Hamburg", customer: { name: "Danube Food Markets GmbH" } } } },
  { id: "s2", amount: 33000, status: "AVAILABLE", invoice: { invoiceNumber: "INV-6814", currency: "USD", dueDate: "2026-12-14", shipment: { origin: "Shenzhen", destination: "Hamburg", customer: { name: "Rheinland Components AG" } } } },
  { id: "s3", amount: 6150, status: "AVAILABLE", invoice: { invoiceNumber: "INV-4821", currency: "USD", dueDate: "2027-01-08", shipment: { origin: "Shanghai", destination: "Rotterdam", customer: { name: "Nordlicht Retail BV" } } } },
];
const SAMPLE_SHIPMENTS: RawShipment[] = [
  { id: "a", origin: "Shenzhen", destination: "Hamburg", expectedCost: 28000, actualCost: 33000, expectedCostCurrency: "USD", actualCostCurrency: "USD" },
  { id: "b", origin: "Shanghai", destination: "Rotterdam", expectedCost: 5900, actualCost: 6150, expectedCostCurrency: "USD", actualCostCurrency: "USD" },
  { id: "c", origin: "Ningbo", destination: "Hamburg", expectedCost: 4100, actualCost: 4600, expectedCostCurrency: "USD", actualCostCurrency: "USD" },
];

async function withFallback<T>(live: () => Promise<T>, sample: () => T): Promise<{ data: T; source: Source }> {
  try {
    return { data: await live(), source: "live" };
  } catch {
    return { data: sample(), source: "sample" };
  }
}

// ───────── tools ─────────

export interface ToolOutcome {
  ok: boolean;
  ms: number;
  source: Source;
  /** Compact, model-safe summary. */
  data: Record<string, unknown>;
  card?: Card;
}

function receivableRow(r: RawReceivable) {
  const inv = r.invoice ?? {};
  const ship = inv.shipment ?? {};
  return {
    id: r.id,
    invoice: clean(inv.invoiceNumber, 20),
    customer: clean(ship.customer?.name, 32),
    route: `${clean(ship.origin, 16)} to ${clean(ship.destination, 16)}`,
    amount: r.amount,
    currency: inv.currency ?? "USD",
    due: inv.dueDate?.slice(0, 10) ?? "",
    status: r.status,
  };
}

async function receivables() {
  return withFallback(() => get<RawReceivable[]>("/api/receivables"), () => SAMPLE_RECEIVABLES);
}

async function shipments() {
  return withFallback(() => get<RawShipment[]>("/api/shipments"), () => SAMPLE_SHIPMENTS);
}

async function financialHealth(): Promise<Omit<ToolOutcome, "ms">> {
  const { data, source } = await receivables();
  const rows = data.map(receivableRow).filter((r) => r.amount > 0);
  const open = rows.filter((r) => r.status === "AVAILABLE");
  const financed = rows.filter((r) => r.status === "FINANCED");
  const all = totalsText(rows);
  const top = [...rows].sort((a, b) => b.amount - a.amount).slice(0, 4);
  return {
    ok: true,
    source,
    data: { count: rows.length, total: all.text, openCount: open.length, openTotal: totalsText(open).text, financedCount: financed.length, financedTotal: totalsText(financed).text, largest: top.map((r) => `${r.customer} ${fmtMoney(r.amount, r.currency)}`) },
    card: {
      kind: "metrics",
      title: "Cash trapped in unpaid invoices",
      source,
      items: [
        { label: "Outstanding", value: all.text.slice(0, 40), tone: "warn" },
        { label: "Invoices", value: String(rows.length), tone: "neutral" },
        { label: "Available to finance", value: totalsText(open).text.slice(0, 40), tone: "good" },
        { label: "Already financed", value: totalsText(financed).text.slice(0, 40), tone: "neutral" },
      ],
    },
  };
}

async function leakage(): Promise<Omit<ToolOutcome, "ms">> {
  const { data, source } = await shipments();
  const over: { route: string; customer: string; amount: number; currency: string; expected: number; actual: number }[] = [];
  let fxReview = 0;
  for (const s of data) {
    const currencies = new Set([s.expectedCostCurrency, s.actualCostCurrency, ...(s.invoices ?? []).map((i) => i.currency)].filter(Boolean));
    if (currencies.size > 1) {
      fxReview++;
      continue;
    }
    if (s.actualCost && s.expectedCost && s.actualCost > s.expectedCost) {
      over.push({
        route: `${clean(s.origin, 16)} to ${clean(s.destination, 16)}`,
        customer: clean(s.customer?.name, 32),
        amount: s.actualCost - s.expectedCost,
        currency: [...currencies][0] ?? "USD",
        expected: s.expectedCost,
        actual: s.actualCost,
      });
    }
  }
  over.sort((a, b) => b.amount - a.amount);
  const total = totalsText(over);
  return {
    ok: true,
    source,
    data: { count: over.length, total: total.text, needsFxReview: fxReview, biggest: over.slice(0, 3).map((o) => `${o.route}: expected ${fmtMoney(o.expected, o.currency)}, paid ${fmtMoney(o.actual, o.currency)}`) },
    card: {
      kind: "list",
      title: `Money leaking: ${total.text}`.slice(0, 60),
      source,
      rows: over.slice(0, 5).map((o) => ({ left: o.route, sub: `Expected ${fmtMoney(o.expected, o.currency)} · paid ${fmtMoney(o.actual, o.currency)}`, right: `+${fmtMoney(o.amount, o.currency)}`, tone: "bad" as const })),
      footnote: fxReview ? `${fxReview} shipment${fxReview > 1 ? "s" : ""} mix currencies and need an FX check first.` : "Actual cost above expected cost. Verify against the contract terms.",
    },
  };
}

async function shipmentStats(): Promise<Omit<ToolOutcome, "ms">> {
  const [{ data: ships, source }, { data: recs }] = await Promise.all([shipments(), receivables()]);
  const unpaid = recs.filter((r) => r.amount > 0 && r.invoice?.status !== "PAID");
  return {
    ok: true,
    source,
    data: { totalShipments: ships.length, shipmentsWithUnpaidInvoices: unpaid.length, unpaidValue: totalsText(unpaid.map(receivableRow)).text },
    card: {
      kind: "metrics",
      title: "Shipments",
      source,
      items: [
        { label: "Shipments", value: String(ships.length), tone: "neutral" },
        { label: "With unpaid invoices", value: String(unpaid.length), tone: "warn" },
        { label: "Unpaid value", value: totalsText(unpaid.map(receivableRow)).text.slice(0, 40), tone: "warn" },
      ],
    },
  };
}

async function listReceivables(): Promise<Omit<ToolOutcome, "ms">> {
  const { data, source } = await receivables();
  const rows = data.map(receivableRow).filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount);
  return {
    ok: true,
    source,
    data: { count: rows.length, items: rows.slice(0, 8).map((r) => ({ invoice: r.invoice, customer: r.customer, route: r.route, due: r.due, status: r.status, amount: fmtMoney(r.amount, r.currency) })) },
    card: {
      kind: "list",
      title: "Who owes you money",
      source,
      rows: rows.slice(0, 6).map((r) => ({ left: r.customer, sub: `${r.invoice} · ${r.route}${r.due ? ` · due ${r.due}` : ""}`, right: fmtMoney(r.amount, r.currency), tone: r.status === "FINANCED" ? ("good" as const) : ("warn" as const) })),
      footnote: "Green: already financed. Amber: still waiting for payment.",
    },
  };
}

async function financingOffers(args: Record<string, string>): Promise<Omit<ToolOutcome, "ms">> {
  const { data, source } = await receivables();
  const rows = data.map(receivableRow).filter((r) => r.amount > 0 && r.status === "AVAILABLE");
  const pick = rows.find((r) => r.id === args.receivableId) ?? [...rows].sort((a, b) => b.amount - a.amount)[0];
  if (!pick) return { ok: false, source, data: { error: "No open receivable to finance." } };
  let offers: RawOffer[];
  let offerSource: Source = source;
  try {
    if (source !== "live") throw new Error("sample");
    offers = await get<RawOffer[]>(`/api/financing/offers?receivableId=${encodeURIComponent(pick.id)}`);
  } catch {
    offerSource = "sample";
    offers = [
      { provider: "Simulated Financier A", face_value: pick.amount, face_value_currency: pick.currency, maximum_advance: pick.amount * 0.9, fee_rate: 0.02, term_days: 30, calculated_fee: pick.amount * 0.9 * 0.02 },
      { provider: "Simulated Financier B", face_value: pick.amount, face_value_currency: pick.currency, maximum_advance: pick.amount * 0.94, fee_rate: 0.03, term_days: 30, calculated_fee: pick.amount * 0.94 * 0.03 },
      { provider: "Simulated Financier C", face_value: pick.amount, face_value_currency: pick.currency, maximum_advance: pick.amount * 0.88, fee_rate: 0.015, term_days: 45, calculated_fee: pick.amount * 0.88 * 0.015 },
    ];
  }
  const ranked = offers.map((o) => ({ provider: clean(o.provider, 32), advance: o.maximum_advance, fee: o.calculated_fee, rate: o.fee_rate, term: o.term_days, net: o.maximum_advance - o.calculated_fee, currency: o.face_value_currency }));
  const best = [...ranked].sort((a, b) => b.net - a.net)[0]!;
  return {
    ok: true,
    source: offerSource,
    data: {
      receivable: `${pick.invoice} from ${pick.customer}, ${fmtMoney(pick.amount, pick.currency)}`,
      offers: ranked.map((o) => `${o.provider}: advance ${fmtMoney(o.advance, o.currency)}, fee ${fmtMoney(o.fee, o.currency)} (${(o.rate * 100).toFixed(1)}%), ${o.term} days`),
      bestNet: `${best.provider} puts ${fmtMoney(best.net, best.currency)} in your account today`,
      note: "Offers are simulated. Nothing is financed unless the user does it themselves.",
    },
    card: {
      kind: "list",
      title: `Cash today for ${pick.invoice}`.slice(0, 60),
      source: offerSource,
      rows: ranked.map((o) => ({ left: o.provider, sub: `${(o.rate * 100).toFixed(1)}% fee · ${o.term} days`, right: fmtMoney(o.net, o.currency), tone: o === best ? ("good" as const) : ("neutral" as const) })),
      footnote: `Invoice ${fmtMoney(pick.amount, pick.currency)} from ${pick.customer}. Simulated offers; you decide.`,
    },
  };
}

export async function runFreightTool(tool: FreightTool, args: Record<string, string> = {}): Promise<ToolOutcome> {
  const t0 = Date.now();
  try {
    const r =
      tool === "get_financial_health"
        ? await financialHealth()
        : tool === "detect_money_leakage"
          ? await leakage()
          : tool === "get_shipment_stats"
            ? await shipmentStats()
            : tool === "list_receivables"
              ? await listReceivables()
              : await financingOffers(args);
    return { ...r, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, source: "sample", data: { error: (e as Error).message.slice(0, 120) } };
  }
}

/** Find a stored invoice by its number, for the PDF audit. */
export async function findInvoice(invoiceNumber: string) {
  const { data, source } = await receivables();
  const hit = data.find((r) => r.invoice?.invoiceNumber?.toLowerCase() === invoiceNumber.toLowerCase());
  return hit ? { ...receivableRow(hit), source } : null;
}

/** Tool definitions for the LLM. Read-only, no arguments except an optional receivable id. */
export const FREIGHT_TOOL_DEFS: { name: FreightTool; description: string; parameters: Record<string, unknown> }[] = [
  { name: "get_financial_health", description: "Outstanding receivables: how much cash is trapped in unpaid customer invoices.", parameters: { type: "object", properties: {} } },
  { name: "detect_money_leakage", description: "Shipments where the actual cost exceeded the expected cost (money leaking).", parameters: { type: "object", properties: {} } },
  { name: "get_shipment_stats", description: "Shipment counts and the value of unpaid invoices.", parameters: { type: "object", properties: {} } },
  { name: "list_receivables", description: "Which customers owe money: invoice, route, amount, due date and status.", parameters: { type: "object", properties: {} } },
  { name: "get_financing_offers", description: "Simulated financing offers (cash advance today) for the largest open receivable.", parameters: { type: "object", properties: {} } },
];
