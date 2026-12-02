import { ArrowLink, CircleArrow, Eyebrow, GridLines, IMG, Roll, Spinner } from "./ui";
import { ServiceTabs } from "./ServiceTabs";

/* ------------------------------------------------------------------ Hero */
export function Hero() {
  return (
    <section className="hero" data-companion="hero">
      <div className="hero-media" aria-hidden>
        <img src={IMG("TGJesZK2225vuaurr9SZfAVeFlQ.png")} alt="" />
        <video
          src="/videos/hero.mp4"
          poster={IMG("LNpyeDD8ztZmGvKqpNChKP6suuU.png")}
          autoPlay
          muted
          loop
          playsInline
        />
      </div>
      <GridLines />
      <div className="wrap hero-content">
        <div className="glass hero-box reveal">
          <Eyebrow>The Financial OS for Global Freight</Eyebrow>
          <h1 className="t-h1">
            Move Goods &amp; <br />
            Money, Faster.
          </h1>
          <p className="t-lead">
            Janus is the platform bridging freight intelligence, settlement, and finance for global forwarders
            and carriers.
          </p>
          <a href="#platform" className="btn-brand hero-cta t-mono" data-companion="hero-see-how">
            <Roll>See How It Works</Roll>
          </a>
        </div>
        <a href="#demo" className="glass speak reveal" data-companion="hero-speak-team">
          <span className="avatars">
            <span>
              <img src={IMG("xjHAN2rZ7TjjP6aPB3k54MMmw.png")} alt="Smiling man" />
            </span>
            <span>
              <img src={IMG("nBxZXMfGEfnJYDk8kIRrDjLemsQ.png")} alt="Smiling woman" />
            </span>
          </span>
          <span className="t-mono" style={{ flex: 1 }}>
            Speak with our team
          </span>
          <CircleArrow />
        </a>
      </div>
      <div className="hero-glow" data-glow="hero" aria-hidden>
        <img src={IMG("hDfxnGljYdGCeeNcqyuzZvDSxg.png")} alt="" />
      </div>
    </section>
  );
}

/* ------------------------------------------------- Work (sticky stack) */
const PROJECTS = [
  {
    id: "product-intelligence",
    title: "Freight Intelligence",
    body: "Freight Intelligence turns scattered carrier data into structured rates and accurate quotes.",
    shape: { kind: "sq" as const, base: 200, step: 20, phase: 0 },
  },
  {
    id: "product-settlement",
    title: "Freight Settlement",
    body: "Freight Settlement automatically audits invoices by matching contracted rates, surcharges, and terms before anything goes out or gets paid.",
    shape: { kind: "ci" as const, base: 250, step: 25, phase: 1 },
  },
  {
    id: "product-finance",
    title: "Freight Finance",
    body: "Freight Finance moves money faster and unlocks cash tied up in open freight invoices.",
    shape: { kind: "tri" as const, base: 200, step: 20, phase: 0.5 },
  },
];

export function Work() {
  return (
    <section className="work" id="forwarders">
      <div className="wrap">
        <div className="center-title reveal">
          <Eyebrow>Built for freight forwarders</Eyebrow>
          <h2 className="t-h2">
            Control costs, pricing, payments, <br />
            and cash.
          </h2>
          <p className="t-lead">Janus handles your rates so you quote accurately, settle instantly, and move more freight.</p>
        </div>
      </div>
      <div className="stack">
        {PROJECTS.map((p, i) => (
          <article key={p.id} className="project" style={{ top: 72 + i * 40 }} data-companion={p.id}>
            <div className="noise" />
            <div className="project-inner">
              <div className="project-text">
                <h4 className="t-h4">{p.title}</h4>
                <p className="t-lead">{p.body}</p>
              </div>
              <div className="project-asset">
                <Spinner {...p.shape} />
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Customers */
export function Customers() {
  return (
    <section className="customers">
      <div className="customers-glow" data-glow="enter" aria-hidden>
        <img src={IMG("hDfxnGljYdGCeeNcqyuzZvDSxg.png")} alt="" />
      </div>
      <div className="wrap">
        <div className="center-title reveal">
          <Eyebrow color="#3b3b33">Run freight on Janus</Eyebrow>
          <h2 className="t-h2 light">
            Unlock profit trapped <br />
            in your operations.
          </h2>
          <p className="t-lead">Rate data, invoice audits, and instant payment built for forwarders.</p>
          <ArrowLink href="#platform" color="#3b3b33" data-companion="customers-learn-more">
            Learn More
          </ArrowLink>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Route */
const NODES = [
  { label: "Order", icon: "uvGxFn4i1jCaWyLZqlZD6Ue0lOk.png" },
  { label: "Janus", icon: "9pH2Xthm4EnjRCnqaUqjH65TuA.png" },
  { label: "Cash", icon: "WgkAWUzf5PrKyA69p7V3M5giWuw.png" },
];
const STRIPS = [
  "linear-gradient(90deg, #fff 0%, #eae6df 100%)",
  "linear-gradient(90deg, #fff 0%, #fff 100%)",
];

export function Route() {
  return (
    <section className="route" data-companion="order-to-cash">
      <div className="route-circles" aria-hidden>
        <img src={IMG("bzDyI8v0301bTqsD4Fvy6VKEMw.svg")} alt="" />
      </div>
      <div className="route-stage reveal">
        <div className="route-media">
          <img
            src={IMG("Bp7UtYzLmVZzc3JzmpB3UaEJoSY.png")}
            alt="Distribution center surrounded by empty parking spaces and autumn trees"
          />
        </div>
        <div className="flow">
          {NODES.map((n, i) => (
            <FlowPart key={n.label} node={n} strip={STRIPS[i]} />
          ))}
        </div>
      </div>
    </section>
  );
}

function FlowPart({ node, strip }: { node: (typeof NODES)[number]; strip?: string }) {
  return (
    <>
      <div className="flow-node">
        <div className="flow-icon">
          <img src={IMG(node.icon)} alt="Icon" />
        </div>
        <p className="t-mono">{node.label}</p>
      </div>
      {strip && (
        <div className="flow-strip" aria-hidden>
          <i style={{ background: strip }} />
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------- Services */
export function Services() {
  return (
    <section className="services" id="platform">
      <GridLines />
      <div className="services-noise" aria-hidden />
      <div className="wrap">
        <div className="reveal">
          <Eyebrow>Platform</Eyebrow>
          <h2 className="t-h1">From order to cash. Streamlined.</h2>
          <p className="t-lead">
            Janus brings structure, clarity, and control to freight forwarders&apos; financial operations. We track
            profitability at the shipment level. We cross-reference your data to eliminate overcharges and disputes
            so your money moves faster.
          </p>
        </div>
        <ServiceTabs />
      </div>
    </section>
  );
}

/* --------------------------------------------------------- Integrations */
const LOGOS: [string, number][] = [
  ["OZjCaPU2LMU35NqkTJ1r3Wayq8.png", 62],
  ["eFch1TbzdYGQx5WbCORvhjXE4.png", 45],
  ["4jeNWc6Q6i58eDezmhW1SkXptow.png", 288],
  ["TD18nsHAOEO1qSA3jeQCJ6IYe5I.png", 138],
  ["lc66LMPpXdReE5PozGMJPxzDS3Q.png", 86],
  ["jwvPGqxMfmcQn97hW74RHx82QU.png", 43],
  ["kZmWsTtZKut0MawPK9Aoi3wcM.png", 178],
  ["4zq1au3aFYRlyztgnrDjvJXHyw.png", 178],
  ["2NuRWfsJ3x5ExzVcItBH2ztYGEk.png", 66],
  ["rAkbIwB9wx7kgaXUnkhXGKkirsk.png", 93],
  ["txXNbjH8Kf7Z5x4DbQGlqAyQKA.png", 260],
  ["SILPYILcqK35UH13K4BxJGq3iI.png", 171],
  ["4s4bbB51hot2fkAeR1MxOUF64xk.png", 78],
  ["ESGmT82ePtNDKUj2ENvhVAMXMq4.png", 167],
  ["tZXMYOS9pAdryD7Tf3ipGjFA.png", 164],
];

export function Integrations() {
  const row = [...LOGOS, ...LOGOS];
  return (
    <section className="integrations" id="integrations" data-companion="integrations">
      <div className="integrations-inner">
        <p className="t-mono" style={{ margin: 0 }}>
          [Integrations]
        </p>
        <div className="marquee">
          <ul>
            {row.map(([src, w], i) => (
              <li key={i} aria-hidden={i >= LOGOS.length}>
                <img src={IMG(src)} alt="Logo" style={{ width: w }} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ CTA */
export function Cta() {
  return (
    <section className="cta" id="demo">
      <div className="cta-card">
        <div className="cta-video" aria-hidden>
          <video src="/videos/cta.mp4" autoPlay muted loop playsInline />
        </div>
        <Spinner kind="sq" base={300} step={30} glow={false} />
        <Spinner kind="ci" base={300} step={30} glow={false} phase={1} />
        <Spinner kind="tri" base={300} step={30} glow={false} phase={0.5} />
        <div className="cta-scrim" aria-hidden />
        <div className="cta-content">
          <div className="wrap reveal">
            <Eyebrow>Get Started</Eyebrow>
            <h2>Move Goods &amp; Money, Faster.</h2>
            <ArrowLink href="#demo" color="#fff" data-companion="cta-schedule-demo">
              Schedule Demo
            </ArrowLink>
          </div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- Footer */
export function Footer() {
  return (
    <footer className="footer">
      <GridLines />
      <div className="wrap">
        <div className="footer-top">
          <div>
            <img className="footer-logo" src={IMG("H1aeOeW9fywnJNNVlJFdkn86d6k.svg")} alt="Janus" />
            <h5 className="footer-tag">The Financial OS for Global Freight</h5>
          </div>
          <div className="footer-menu">
            <Eyebrow>Main pages</Eyebrow>
            <nav>
              <a href="#" className="current">
                Home
              </a>
              <a href="#platform">Platform</a>
              <a href="#integrations">Integrations</a>
              <a href="#">Manifesto</a>
              <a href="#">For Investors</a>
            </nav>
          </div>
        </div>
        <div className="footer-bottom">
          <div>
            <div className="footer-legal">
              <a href="#">Terms</a>
              <a href="#">Privacy</a>
              <a href="#">Imprint</a>
            </div>
            <p>© 2026 Janus Solutions.</p>
            <p style={{ opacity: 0.5 }}>All rights reserved.</p>
          </div>
          <div className="socials">
            <a href="#" aria-label="LinkedIn">
              <svg width="18" height="18" viewBox="0 0 18 18">
                <path
                  fill="#f8f8f3"
                  d="M16.668 0H1.329C.594 0 0 .58 0 1.297v15.402C0 17.416.594 18 1.329 18h15.339C17.402 18 18 17.416 18 16.703V1.297C18 .58 17.402 0 16.668 0ZM5.34 15.339H2.668V6.746H5.34Zm-1.336-9.763a1.547 1.547 0 1 1 0-3.094 1.547 1.547 0 0 1 0 3.094Zm11.335 9.763H12.67v-4.177c0-.995-.017-2.278-1.388-2.278-1.389 0-1.6 1.086-1.6 2.208v4.247H7.017V6.746h2.56v1.175h.035c.355-.675 1.227-1.389 2.524-1.389 2.703 0 3.203 1.779 3.203 4.092Z"
                />
              </svg>
            </a>
            <a href="#" aria-label="X">
              <svg width="18" height="18" viewBox="0 0 18 18">
                <path
                  fill="#f8f8f3"
                  d="M14.176.865h2.76l-6.03 6.892L18 17.134h-5.555l-4.35-5.687-4.978 5.687H.355l6.451-7.372L0 .865h5.696l3.932 5.199Zm-.968 14.618h1.529L4.865 2.43H3.224Z"
                />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
