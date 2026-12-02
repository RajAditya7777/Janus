"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, X } from "lucide-react";
import type { Card } from "@/lib/companion/actions";
import { petReact } from "@/lib/companion/page-reactions";
import { PET_NAME, SLOT_OPTIONS, VOLUME_OPTIONS, validate, type ElementId, type ValidationRule } from "@/lib/companion/registry";
import { useCompanion, useGuidedField } from "./CompanionProvider";
import { DataCard } from "./Cards";
import { MoneyFlow } from "./MoneyFlow";

/** Mounts whichever companion view is open, and opens the demo form from the site's demo buttons. */
export function CompanionViews() {
  const { view, openView } = useCompanion();

  // Every "Schedule demo" / "Speak with our team" button on the page opens the form.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const hit = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-companion="nav-schedule-demo"],[data-companion="cta-schedule-demo"],[data-companion="hero-speak-team"]');
      if (!hit) return;
      e.preventDefault();
      openView("demo_form");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [openView]);

  return (
    <AnimatePresence>
      {view === "money_flow" && <MoneyFlow key="flow" />}
      {view === "demo_form" && <DemoForm key="demo" />}
      {view === "freight_dashboard" && <FreightDashboard key="dash" />}
    </AnimatePresence>
  );
}

// ───────────────────────────── Demo request form ─────────────────────────────

function Field({ id, label, rule, value, onChange, type = "text", options, placeholder }: { id: ElementId; label: string; rule: ValidationRule; value: string; onChange(v: string): void; type?: string; options?: readonly string[]; placeholder?: string }) {
  const [touched, setTouched] = useState(false);
  const guided = useGuidedField(id, value, onChange);
  const problem = value ? validate(rule, value) : null;
  return (
    <label className={`dfield ${touched && problem ? "bad" : ""} ${value && !problem ? "ok" : ""}`} data-companion={id}>
      <span>{label}</span>
      {options ? (
        <select value={value} onChange={(e) => guided(e.target.value)} onBlur={() => setTouched(true)}>
          <option value="">Select…</option>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input type={type} value={value} placeholder={placeholder} onChange={(e) => guided(e.target.value)} onBlur={() => setTouched(true)} autoComplete={type === "email" ? "email" : id === "demo-name" ? "name" : "organization"} />
      )}
      {touched && problem && <em>{problem}</em>}
    </label>
  );
}

function DemoForm() {
  const { closeView, guide, run } = useCompanion();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [volume, setVolume] = useState("");
  const [slot, setSlot] = useState("");
  const [sent, setSent] = useState(false);
  const valid = !validate("person-name", name) && !validate("email", email) && !validate("company", company) && !validate("volume", volume) && !validate("slot", slot);

  return (
    <motion.div className="dmodal-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && closeView()}>
      <motion.form
        role="dialog"
        aria-label="Request a demo"
        className="dmodal"
        data-companion="demo-form"
        initial={{ y: 24, scale: 0.97 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 16, opacity: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          setSent(true);
          if (run) guide.cancel();
          petReact("cheer", "Demo requested!");
        }}
      >
        <button type="button" className="dmodal-x" aria-label="Close" onClick={closeView}>
          <X size={18} />
        </button>
        {sent ? (
          <div className="dmodal-done">
            <CheckCircle2 size={40} />
            <h3>You&apos;re on the list, {name.split(" ")[0]}.</h3>
            <p>
              The Janus team will email {email} to confirm a {slot.toLowerCase()} slot. {PET_NAME} filled the form, you sent it.
            </p>
            <button type="button" className="mf-btn primary" onClick={closeView}>
              Back to the site
            </button>
          </div>
        ) : (
          <>
            <p className="eyebrow-s">Get started</p>
            <h3>Request a demo</h3>
            <p className="dmodal-sub">30 minutes with the Janus team, on your lanes and your invoices. Tell {PET_NAME} the details or type them in.</p>
            <div className="dgrid">
              <Field id="demo-name" label="Full name" rule="person-name" value={name} onChange={setName} placeholder="Alex Weber" />
              <Field id="demo-email" label="Work email" rule="email" type="email" value={email} onChange={setEmail} placeholder="alex@forwarder.com" />
              <Field id="demo-company" label="Company" rule="company" value={company} onChange={setCompany} placeholder="Weber Logistics GmbH" />
              <Field id="demo-volume" label="Shipments per month" rule="volume" value={volume} onChange={setVolume} options={VOLUME_OPTIONS} />
              <Field id="demo-slot" label="Preferred time" rule="slot" value={slot} onChange={setSlot} options={SLOT_OPTIONS} />
            </div>
            <button type="submit" className="mf-btn primary dsubmit" disabled={!valid} data-companion="demo-submit">
              Request demo
            </button>
            <p className="pet-fine">Demo clone: the request stays in this browser.</p>
          </>
        )}
      </motion.form>
    </motion.div>
  );
}

// ───────────────────────────── Live freight dashboard ─────────────────────────────

const TOOLS = ["get_financial_health", "detect_money_leakage", "list_receivables", "get_financing_offers"] as const;

function FreightDashboard() {
  const { closeView, say } = useCompanion();
  const [cards, setCards] = useState<(Card | null)[]>([null, null, null, null]);

  useEffect(() => {
    let alive = true;
    Promise.all(
      TOOLS.map((tool) =>
        fetch("/api/freight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool }) })
          .then((r) => r.json())
          .catch(() => null),
      ),
    ).then((res) => {
      if (!alive) return;
      setCards(res.map((r) => r?.card ?? null));
      const [health, leak] = res;
      if (health?.total) void say(`You have ${health.count} unpaid invoices worth ${health.total}, and ${leak?.count ?? 0} shipments leaking ${leak?.total ?? "nothing"}. Freight Settlement and Freight Finance fix exactly these two things.`, { log: true });
    });
    return () => {
      alive = false;
    };
  }, [say]);

  return (
    <motion.div className="mf-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && closeView()}>
      <motion.div className="dash" role="dialog" aria-label="Live freight dashboard" initial={{ y: 24 }} animate={{ y: 0 }}>
        <header className="mf-head">
          <div>
            <p className="eyebrow-s">Your freight back office · via freight-mcp</p>
            <h2>Where your money is</h2>
          </div>
          <button type="button" className="mf-x" aria-label="Close" onClick={closeView}>
            <X size={18} />
          </button>
        </header>
        <div className="dash-grid">
          {cards.map((c, i) => (c ? <DataCard key={i} card={c} /> : <div key={i} className="pcard skeleton" />))}
        </div>
      </motion.div>
    </motion.div>
  );
}
