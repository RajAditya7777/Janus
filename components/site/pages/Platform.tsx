import Link from "next/link";
import { Eyebrow, GridLines, IMG, Roll, Spinner } from "../ui";
import { CustomForm } from "./CustomForm";

/** The seven steps of the order-to-cash diagram ("Financial clarity"), placed as on the live site. */
const STEPS = [
  { id: "proc-order", label: "Order", icon: "uvGxFn4i1jCaWyLZqlZD6Ue0lOk.png", x: 109, y: 201 },
  { id: "proc-rates", label: "Rate Management", icon: "XQYBU1zkLaKjL60XPBA7U6jJA.png", x: 345, y: 72 },
  { id: "proc-quoting", label: "Quoting", icon: "H3YkcVZAR22DOl9kkbaKBGIcJiA.png", x: 345, y: 312 },
  { id: "proc-profit", label: "Shipment Profitability", icon: "uNGRQcJm7OuhoxDQABLoyBK5g.png", x: 581, y: 192 },
  { id: "proc-invoice", label: "Invoice Generation", icon: "9xQRSK1QgJ5NbbI6Lz2pNmvVBbk.png", x: 817, y: 72 },
  { id: "proc-payment", label: "Payment", icon: "i62vittDkMg3Kcm1Z8dhHzjpM.png", x: 817, y: 330 },
  { id: "proc-capital", label: "Working Capital", icon: "WgkAWUzf5PrKyA69p7V3M5giWuw.png", x: 1053, y: 201 },
];

const BENEFIT_ICON = "Fs0H9nnBGYnCk6bTWFX4ms73E0.png";

function Benefits({ items, id, two = false }: { items: string[]; id: string; two?: boolean }) {
  return (
    <div className={`benefits${two ? " two" : ""}`} data-companion={id}>
      {items.map((b) => (
        <div key={b} className="benefit">
          <img src={IMG(BENEFIT_ICON)} alt="" />
          <span>{b}</span>
        </div>
      ))}
    </div>
  );
}

function Feature({ id, icon, title, body }: { id: string; icon: string; title: string; body: string }) {
  return (
    <article className="pfeature reveal" data-companion={id}>
      <span className="pfeature-icon">
        <img src={IMG(icon)} alt="" />
      </span>
      <h4>{title}</h4>
      <p>{body}</p>
    </article>
  );
}

export function PlatformPage() {
  return (
    <>
      {/* Hero */}
      <section className="phero" data-companion="platform-hero">
        <div className="hero-media" aria-hidden>
          <img src={IMG("1skYLAFDCV1X4UKVOOtFzXodE.png")} alt="" />
          <img src={IMG("TGJesZK2225vuaurr9SZfAVeFlQ.png")} alt="" />
          <video src="/videos/IDz2BvZ0LDrjk5792hZsGsN1Sg.mp4" autoPlay muted loop playsInline />
        </div>
        <GridLines />
        <div className="wrap phero-content reveal">
          <Eyebrow color="#fff">Platform</Eyebrow>
          <h1 className="t-h1">The financial platform for global freight</h1>
          <p className="phero-lead">
            Janus brings pricing, operations, invoicing, and finance into one system, so freight forwarders can move faster, get paid sooner, and operate without
            friction across borders.
          </p>
          <Link href="#process" className="btn-brand phero-cta t-mono" data-companion="platform-how-it-works">
            <Roll>How It Works</Roll>
          </Link>
        </div>
      </section>

      {/* Order to cash: "Financial clarity" */}
      <section className="process" id="process" data-companion="platform-process">
        <div className="wrap">
          <div className="process-head reveal">
            <div>
              <Eyebrow>Solution</Eyebrow>
              <h2 className="t-h2 light">Financial clarity.</h2>
            </div>
            <p className="t-lead">Janus helps freight forwarders streamline the order-to-cash cycle, providing full visibility into the financial status at the shipment level.</p>
          </div>
          <div className="process-card reveal" data-companion="process-diagram">
            <img className="process-circles" src={IMG("bzDyI8v0301bTqsD4Fvy6VKEMw.svg")} alt="" aria-hidden />
            <svg className="process-lines" viewBox="0 0 1318 595" preserveAspectRatio="none" aria-hidden>
              <g stroke="#263348" strokeDasharray="3 3" fill="none">
                <path d="M281 397H306M329 120H306V473H329" />
                <path d="M517 120H540V473H517M540 397H565" />
                <path d="M753 397H777M801 120H777V473H801" />
                <path d="M989 120H1012V473H989M1012 397H1037" />
              </g>
            </svg>
            {STEPS.map((s) => (
              <div key={s.id} className="pnode" style={{ left: s.x, top: s.y }} data-companion={s.id}>
                <span className="pnode-icon">
                  <img src={IMG(s.icon)} alt="" />
                </span>
                <span className="t-mono">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Freight Intelligence */}
      <section className="psvc" data-companion="platform-intelligence">
        <div className="wrap">
          <div className="psvc-row">
            <div className="psvc-art reveal">
              <Spinner kind="sq" base={150} step={14} glow={false} />
            </div>
            <div className="psvc-text reveal">
              <Eyebrow>Freight Intelligence</Eyebrow>
              <h2 className="t-h2 light">Turn scattered rate data into profitable shipments.</h2>
              <p className="t-lead">Janus consolidates buying and selling rates into a single financial view of every shipment.</p>
              <p className="t-lead">It structures pricing data from emails, PDFs, portals, and spreadsheets so teams can control margins throughout the full shipment lifecycle.</p>
              <Benefits id="intelligence-benefits" items={["Improve conversion rates", "Protect margins", "Eliminate manual work"]} />
            </div>
          </div>
          <div className="pfeatures">
            <Feature id="pf-rates" icon="XQYBU1zkLaKjL60XPBA7U6jJA.png" title="Rates" body="Centralized access to FCL, LCL, NAC, FAK, and spot rates. Janus extracts rates and surcharges from emails, PDFs, images, Excel files, and freight platforms." />
            <Feature id="pf-quotes" icon="H3YkcVZAR22DOl9kkbaKBGIcJiA.png" title="Quotes" body="Quotes are generated with full margin visibility. Faster RFQ responses, higher quote-to-book conversion, and consistent margin protection." />
            <Feature id="pf-shipments" icon="uNGRQcJm7OuhoxDQABLoyBK5g.png" title="Shipments" body="Janus automates order entry from carrier bookings and shipping advices. All shipment data stays synchronized across workflows and your TMS." />
          </div>
        </div>
      </section>

      {/* Freight Settlement */}
      <section className="psvc" data-companion="platform-settlement">
        <div className="wrap">
          <div className="psvc-row reverse">
            <div className="psvc-text reveal">
              <Eyebrow>Freight Settlement</Eyebrow>
              <h2 className="t-h2 light">Control freight spend with automated invoice audits.</h2>
              <p className="t-lead">Janus checks every invoice against rates, surcharges, and shipment data. It flags discrepancies automatically and reconciles charges across carriers and agents.</p>
              <Benefits id="settlement-benefits" items={["Reduce billing errors", "Prevent revenue leakage", "Resolve disputes faster"]} />
            </div>
            <div className="psvc-art reveal">
              <Spinner kind="ci" base={150} step={14} phase={1} glow={false} />
            </div>
          </div>
          <div className="pfeatures">
            <Feature id="pf-invoices" icon="9xQRSK1QgJ5NbbI6Lz2pNmvVBbk.png" title="Invoices" body="Incoming invoices are audited automatically by matching rate confirmations, surcharges, and agreements. Track payables in one place." />
          </div>
        </div>
      </section>

      {/* Freight Finance */}
      <section className="psvc" data-companion="platform-finance">
        <div className="wrap">
          <div className="psvc-row">
            <div className="psvc-art reveal">
              <Spinner kind="tri" base={150} step={14} phase={0.5} glow={false} />
            </div>
            <div className="psvc-text reveal">
              <Eyebrow>Freight Finance</Eyebrow>
              <h2 className="t-h2 light">Move money as efficiently as you move freight.</h2>
              <p className="t-lead">Janus enables global payments with full transparency, lower transaction costs, and instant settlement across currencies.</p>
              <p className="t-lead">At the same time, it unlocks liquidity from open receivables without compromising margins or adding operational complexity.</p>
              <Benefits id="finance-benefits" two items={["Pay faster", "Access credit", "Release cargo faster"]} />
            </div>
          </div>
          <div className="pfeatures">
            <Feature id="pf-payments" icon="i62vittDkMg3Kcm1Z8dhHzjpM.png" title="Payments" body="Receive and send payments globally with near-instant settlement and significantly lower costs than traditional rails." />
            <Feature id="pf-capital" icon="WgkAWUzf5PrKyA69p7V3M5giWuw.png" title="Working Capital" body="Convert open receivables into immediate liquidity. No operational friction." />
          </div>
        </div>
      </section>

      {/* Custom development */}
      <section className="pcustom" data-companion="platform-custom">
        <div className="wrap reveal">
          <Eyebrow>Custom Development</Eyebrow>
          <h3 className="pcustom-title">Looking for something more custom?</h3>
          <p className="pcustom-spots">
            <i /> 15 Spots Left
          </p>
          <p className="t-lead">We work with a limited set of freight forwarders per year to develop bespoke automation solutions. </p>
          <CustomForm />
        </div>
      </section>
    </>
  );
}
