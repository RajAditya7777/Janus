"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Banknote, CalendarClock, Check, ChevronRight, FileSpreadsheet, FileText, Mail, PackageOpen, RotateCcw, Search, Ship, ShieldCheck, X, Zap } from "lucide-react";
import { useCompanion } from "./CompanionProvider";

/**
 * "Follow one shipment": an interactive order-to-cash story. Six stations; at each one the visitor
 * does one small thing (pick the best rate, flag the overcharge, choose how to settle, drag the
 * advance slider) while the pet narrates. Uses the live freight data when the backend is up.
 */

interface Live {
  leakTotal?: string;
  leakCount?: number;
  openTotal?: string;
  openCount?: number;
  bestNet?: string;
  source?: "live" | "sample";
}

const STATIONS = [
  { key: "order", label: "Order", icon: PackageOpen, product: "" },
  { key: "quote", label: "Rate & quote", icon: Search, product: "Freight Intelligence" },
  { key: "ship", label: "Shipment", icon: Ship, product: "Freight Intelligence" },
  { key: "audit", label: "Invoice audit", icon: ShieldCheck, product: "Freight Settlement" },
  { key: "pay", label: "Payment", icon: Zap, product: "Freight Finance" },
  { key: "cash", label: "Cash", icon: Banknote, product: "Freight Finance" },
] as const;

const RATES = [
  { carrier: "Carrier A", price: 4_350, days: 32 },
  { carrier: "Carrier B", price: 3_920, days: 34 },
  { carrier: "Carrier C", price: 4_610, days: 29 },
];
const SELL = 4_800;
const INVOICE = 50_000;
const fmt = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function MoneyFlow() {
  const { say, stopSpeaking, wrapUpSpeaking, closeView, input, setPetState } = useCompanion();
  const [stage, setStage] = useState(0);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<number | null>(null);
  const [flagged, setFlagged] = useState(false);
  const [rail, setRail] = useState<"bank" | "janus" | null>(null);
  const [advance, setAdvance] = useState(0);
  const [live, setLive] = useState<Live>({});
  const [finished, setFinished] = useState(false);
  const spoke = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const call = (tool: string) => fetch("/api/freight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool }) }).then((r) => r.json());
    Promise.all([call("detect_money_leakage"), call("get_financial_health"), call("get_financing_offers")])
      .then(([leak, health, offers]) => {
        if (!mounted.current) return;
        setLive({ leakTotal: leak.total, leakCount: leak.count, openTotal: health.total, openCount: health.count, bestNet: offers.bestNet, source: health.provenance });
      })
      .catch(() => {});
    return () => {
      mounted.current = false;
      stopSpeaking();
    };
  }, [stopSpeaking]);

  /**
   * Every line goes through one queue, so a new line never cuts off one that is still being spoken.
   * `hint` lines (reactions to a wrong click) are dropped if something is already queued, so the
   * pup doesn't fall behind. Skip / close bump the generation and drop whatever is waiting.
   */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const gen = useRef(0);
  const speakQ = useCallback(
    (line: string, opts: { hint?: boolean; state?: "celebrating" } = {}) => {
      if (opts.hint && pending.current > 0) return queue.current;
      const g = gen.current;
      pending.current++;
      queue.current = queue.current.then(async () => {
        pending.current--;
        if (g !== gen.current || !mounted.current) return;
        await say(line, { log: !opts.hint, state: opts.state });
      });
      return queue.current;
    },
    [say],
  );
  const hush = useCallback(() => {
    gen.current++;
    stopSpeaking();
  }, [stopSpeaking]);

  const narrate = useCallback(
    (key: string, line: string) => {
      if (spoke.current.has(key)) return;
      spoke.current.add(key);
      void speakQ(line);
    },
    [speakQ],
  );

  // Narration per station
  useEffect(() => {
    const s = STATIONS[stage]!.key;
    if (finished) return;
    if (s === "order") narrate("order", "A customer needs one 40 foot container from Shenzhen to Hamburg. Without Janus, someone digs through emails, PDFs and spreadsheets for rates. Tap Collect rates.");
    if (s === "quote") narrate("quote", "Janus pulled every rate into one place. Pick the best carrier, and watch your margin appear.");
    if (s === "ship") narrate("ship", "Booked! The order was created automatically from the carrier booking. The container is on its way.");
    if (s === "audit") narrate("audit", "The carrier's invoice just landed. Janus checks every line against your contract. One line looks wrong. Can you spot it?");
    if (s === "pay") narrate("pay", "Now you pay the carrier. Old way: a bank wire, days and fees. Pick how you want to settle.");
    if (s === "cash") narrate("cash", `Your customer owes you ${fmt(INVOICE)}, due in 60 days. Drag the slider to get that cash today with Freight Finance.`);
  }, [stage, finished, narrate]);

  const next = () => {
    hush();
    if (stage < STATIONS.length - 1) setStage(stage + 1);
    else finish();
  };
  /** A step was solved: say the success line to the end, pause a beat, then move on. */
  const complete = (key: string, line?: string, beat = 900) => {
    if (done[key]) return;
    setDone((d) => ({ ...d, [key]: true }));
    setPetState("celebrating");
    // The visitor acted mid-explanation: finish the current sentence, then say the result.
    wrapUpSpeaking();
    const g = gen.current;
    const spoken = line ? speakQ(line, { state: "celebrating" }) : queue.current;
    void spoken.then(() =>
      setTimeout(() => {
        if (!mounted.current || g !== gen.current) return;
        if (key === "cash") return finish();
        setStage((s) => (STATIONS[s]!.key === key && s < STATIONS.length - 1 ? s + 1 : s));
      }, beat),
    );
  };
  const finish = () => {
    setFinished(true);
    hush();
    void speakQ(
      live.leakTotal && live.openTotal
        ? `That's Janus: quote with margin, catch overcharges, settle instantly, cash today. On your real data, ${live.leakTotal} is leaking and ${live.openTotal} is waiting to be paid. Want a demo?`
        : "That's Janus: quote with margin, catch overcharges, settle instantly, and get cash today instead of in 60 days. Want to see it on your own data?",
      { state: "celebrating" },
    );
  };
  const replay = () => {
    hush();
    spoke.current.clear();
    setStage(0);
    setDone({});
    setPicked(null);
    setFlagged(false);
    setRail(null);
    setAdvance(0);
    setFinished(false);
  };

  const margin = picked != null ? SELL - RATES[picked]!.price : 0;
  const best = RATES.reduce((b, r, i) => (r.price < RATES[b]!.price ? i : b), 0);
  const cashToday = done.cash ? INVOICE * 0.9 : (INVOICE * 0.9 * advance) / 100;
  const daysToCash = done.cash ? 0 : 60;
  const station = STATIONS[stage]!;

  return (
    <motion.div className="mf-overlay" role="dialog" aria-label="How money moves through Janus" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="mf-stage" initial={{ y: 30, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 220, damping: 26 }}>
        <header className="mf-head">
          <div>
            <p className="eyebrow-s">Follow one shipment · Order to cash</p>
            <h2>Shenzhen → Hamburg</h2>
          </div>
          <div className="mf-score">
            <Score label="Margin" value={picked != null ? fmt(margin) : "—"} good={picked != null} />
            <Score label="Overcharge caught" value={done.audit ? "$250" : "—"} good={!!done.audit} />
            <Score label="Days to cash" value={String(daysToCash)} good={!!done.cash} />
            <Score label="Cash today" value={fmt(cashToday)} good={cashToday > 0} />
          </div>
          <button type="button" className="mf-x" aria-label="Close" onClick={closeView}>
            <X size={18} />
          </button>
        </header>

        {/* Track */}
        <div className="mf-track">
          <div className="mf-rail">
            <motion.i animate={{ width: `${(Math.min(stage, STATIONS.length - 1) / (STATIONS.length - 1)) * 100}%` }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
          </div>
          {STATIONS.map((s, i) => {
            const Icon = s.icon;
            const state = finished || i < stage ? "past" : i === stage ? "now" : "next";
            return (
              <button key={s.key} type="button" className={`mf-node ${state}`} onClick={() => i <= stage && setStage(i)} disabled={i > stage}>
                <span className="mf-dot">{state === "past" ? <Check size={16} /> : <Icon size={17} />}</span>
                <b>{s.label}</b>
                {s.product && <em>{s.product}</em>}
              </button>
            );
          })}
          <motion.div className="mf-token" animate={{ left: `${100 / 12 + (Math.min(stage + (finished ? 1 : 0), STATIONS.length - 1) * 100) / 6}%` }} transition={{ type: "spring", stiffness: 80, damping: 16 }}>
            <span className="container-box" />
          </motion.div>
        </div>

        {/* Station card */}
        <div className="mf-card">
          <AnimatePresence mode="wait">
            {finished ? (
              <motion.div key="final" className="mf-final" {...fade}>
                <h3>From order to cash, in one flow.</h3>
                <div className="mf-final-grid">
                  <Stat k="Quote" v={`${fmt(margin || SELL - RATES[best]!.price)} margin, visible before you send`} />
                  <Stat k="Settlement" v="$250 overcharge caught before paying" />
                  <Stat k="Payment" v="Settled in seconds, not days" />
                  <Stat k="Finance" v={`${fmt(INVOICE * 0.9)} in the bank today, not in 60 days`} />
                </div>
                {live.leakTotal && (
                  <p className="mf-live">
                    <span className={`pcard-src ${live.source}`}>{live.source === "live" ? "● Live · freight-mcp" : "Sample data"}</span> On your data: {live.leakTotal} leaking across {live.leakCount} shipments, {live.openTotal} waiting in {live.openCount} unpaid invoices{live.bestNet ? `. ${live.bestNet}.` : "."}
                  </p>
                )}
                <div className="mf-actions">
                  <button type="button" className="mf-btn primary" onClick={() => (closeView(), input("Book a demo"))}>
                    Book a demo <ChevronRight size={15} />
                  </button>
                  <button type="button" className="mf-btn" onClick={() => (closeView(), input("Show me where I'm losing money"))}>
                    See my money leaks
                  </button>
                  <button type="button" className="mf-btn ghost" onClick={replay}>
                    <RotateCcw size={14} /> Replay
                  </button>
                </div>
              </motion.div>
            ) : station.key === "order" ? (
              <motion.div key="order" {...fade}>
                <Title n={1} t="A new order comes in" s="Rates are scattered across inboxes, PDFs and spreadsheets." />
                <div className="docs-fly">
                  {[Mail, FileText, FileSpreadsheet, Mail, FileText].map((I, i) => (
                    <motion.span key={i} className="doc-chip" animate={done.order ? { x: 240 - i * 40, y: -10 + i * 6, opacity: 0, scale: 0.6 } : { x: 0, y: 0, opacity: 1 }} transition={{ delay: i * 0.08, duration: 0.7 }}>
                      <I size={15} /> {["Carrier email", "Rate sheet.pdf", "Spot rates.xlsx", "Agent quote", "Surcharges.pdf"][i]}
                    </motion.span>
                  ))}
                  <motion.span className="doc-target" animate={done.order ? { scale: [1, 1.12, 1], opacity: 1 } : { opacity: 0.4 }}>
                    <Search size={16} /> One rate library
                  </motion.span>
                </div>
                <button type="button" className="mf-btn primary" disabled={!!done.order} onClick={() => complete("order", "Done! Five sources, one clean rate library, in seconds.")}>
                  {done.order ? "Rates collected" : "Collect rates"} <ChevronRight size={15} />
                </button>
              </motion.div>
            ) : station.key === "quote" ? (
              <motion.div key="quote" {...fade}>
                <Title n={2} t="Pick a carrier" s={`You sell this shipment at ${fmt(SELL)}. Your margin updates live.`} />
                <div className="rates">
                  {RATES.map((r, i) => (
                    <button
                      key={r.carrier}
                      type="button"
                      className={`rate ${picked === i ? (i === best ? "good" : "meh") : ""}`}
                      onClick={() => {
                        setPicked(i);
                        if (i === best) complete("quote", `Best pick! ${fmt(SELL - r.price)} margin, and you saw it before sending the quote.`);
                        else void speakQ(`That works, but it leaves only ${fmt(SELL - r.price)} margin. Try another?`, { hint: true });
                      }}
                    >
                      <b>{r.carrier}</b>
                      <span>{r.days} days transit</span>
                      <strong>{fmt(r.price)}</strong>
                      <em>Margin {fmt(SELL - r.price)} · {Math.round(((SELL - r.price) / SELL) * 100)}%</em>
                    </button>
                  ))}
                </div>
              </motion.div>
            ) : station.key === "ship" ? (
              <motion.div key="ship" {...fade}>
                <Title n={3} t="Booked and moving" s="The order was created from the carrier booking automatically. No retyping." />
                <div className="sea">
                  <motion.span className="ship" initial={{ left: "0%" }} animate={{ left: "86%" }} transition={{ duration: 3.2, ease: "easeInOut" }} onAnimationComplete={() => complete("ship", undefined, 300)}>
                    <Ship size={26} />
                  </motion.span>
                  <span className="port l">Shenzhen</span>
                  <span className="port r">Hamburg</span>
                </div>
              </motion.div>
            ) : station.key === "audit" ? (
              <motion.div key="audit" {...fade}>
                <Title n={4} t="Carrier invoice: tap the line that's wrong" s="Janus compares every charge with your contract before you pay." />
                <table className="audit">
                  <thead>
                    <tr>
                      <th>Charge</th>
                      <th>Contract</th>
                      <th>Invoiced</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["Ocean freight", 3_920, 3_920],
                      ["Port handling (THC)", 420, 420],
                      ["Bunker surcharge (BAF)", 900, 1_150],
                      ["Documentation", 85, 85],
                    ].map(([c, a, b]) => {
                      const wrong = a !== b;
                      return (
                        <tr
                          key={c as string}
                          className={`${wrong && flagged ? "flag" : ""} ${!wrong && flagged ? "ok" : ""}`}
                          onClick={() => {
                            if (done.audit) return;
                            if (wrong) {
                              setFlagged(true);
                              complete("audit", "Caught it! The bunker surcharge was billed 250 dollars above contract. Janus flags it before a cent leaves your account.");
                            } else void speakQ("That line matches the contract. Look for the one that doesn't.", { hint: true });
                          }}
                        >
                          <td>{c}</td>
                          <td>{fmt(a as number)}</td>
                          <td>
                            {fmt(b as number)} {wrong && flagged && <span className="tag">+$250</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {flagged && live.leakTotal && (
                  <p className="mf-live">
                    <span className={`pcard-src ${live.source}`}>{live.source === "live" ? "● Live" : "Sample"}</span> In your freight data, {live.leakCount} shipments went over budget: {live.leakTotal}.
                  </p>
                )}
              </motion.div>
            ) : station.key === "pay" ? (
              <motion.div key="pay" {...fade}>
                <Title n={5} t="Pay the carrier" s="Same amount. Very different speed and cost." />
                <div className="rails">
                  <button
                    type="button"
                    className={`railopt ${rail === "bank" ? "meh" : ""}`}
                    onClick={() => {
                      setRail("bank");
                      void speakQ("A bank wire takes three to five days, plus fees and FX spread. There's a faster way.", { hint: true });
                    }}
                  >
                    <CalendarClock size={20} />
                    <b>Bank wire</b>
                    <span>3 to 5 days · wire fees · FX spread</span>
                  </button>
                  <button
                    type="button"
                    className={`railopt ${rail === "janus" ? "good" : ""}`}
                    onClick={() => {
                      setRail("janus");
                      complete("pay", "Settled in seconds with Janus, and cheaper than the bank rails.");
                    }}
                  >
                    <Zap size={20} />
                    <b>Janus settlement</b>
                    <span>Seconds · lower cost · global</span>
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div key="cash" {...fade}>
                <Title n={6} t="Don't wait 60 days" s={`Your customer owes ${fmt(INVOICE)}. Advance up to 90% today.`} />
                <div className="advance">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={done.cash ? 100 : advance}
                    disabled={!!done.cash}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setAdvance(v);
                      if (v >= 98) complete("cash", `${fmt(INVOICE * 0.9)} in your account today. That's working capital, unlocked from an invoice that was just sitting there.`);
                    }}
                    aria-label="Advance amount"
                  />
                  <div className="advance-meter">
                    <motion.i animate={{ width: `${done.cash ? 100 : advance}%` }} />
                    <span>{fmt(cashToday)} today</span>
                  </div>
                  {live.openTotal && (
                    <p className="mf-live">
                      <span className={`pcard-src ${live.source}`}>{live.source === "live" ? "● Live" : "Sample"}</span> Your open invoices: {live.openTotal} across {live.openCount}.
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {!finished && (
          <footer className="mf-foot">
            <span>
              Step {stage + 1} of {STATIONS.length}
              {station.product ? ` · ${station.product}` : ""}
            </span>
            <button type="button" className="mf-btn ghost" onClick={next}>
              {stage === STATIONS.length - 1 ? "Finish" : "Skip"} <ChevronRight size={14} />
            </button>
          </footer>
        )}
      </motion.div>
    </motion.div>
  );
}

const fade = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 }, transition: { duration: 0.25 } };

function Title({ n, t, s }: { n: number; t: string; s: string }) {
  return (
    <div className="mf-title">
      <span>{String(n).padStart(2, "0")}</span>
      <div>
        <h3>{t}</h3>
        <p>{s}</p>
      </div>
    </div>
  );
}
function Score({ label, value, good }: { label: string; value: string; good: boolean }) {
  return (
    <div className={`score ${good ? "good" : ""}`}>
      <span>{label}</span>
      <motion.b key={value} initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        {value}
      </motion.b>
    </div>
  );
}
function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="stat">
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}
