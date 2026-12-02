import { CenterHero } from "../Page";
import { IMG, Spinner } from "../ui";
import { DoctrineToc } from "./DoctrineToc";

export const DOCTRINE_SECTIONS = [
  { id: "north-star", title: "Our North Star" },
  { id: "mission", title: "Our Mission" },
  { id: "origin", title: "Our Origin" },
  { id: "convictions", title: "Our Convictions" },
  { id: "method", title: "Our Method" },
  { id: "builders", title: "The Builders" },
];

const BUILDERS = [
  {
    role: "Co-founder, Growth & Ops",
    name: "Philipp Tessmann",
    img: "nBxZXMfGEfnJYDk8kIRrDjLemsQ.png",
    links: { linkedin: "https://www.linkedin.com/in/philipptessmann/", x: "https://x.com/jptesm" },
    bio: "Freight operator with hands-on experience managing and deploying digital solutions across major freight forwarding companies and logistics platforms. Specialized in operational excellence, workflow design, and the practical realities of running global supply chains.",
  },
  {
    role: "Co-founder, Product & Finance",
    name: "Newton Davis",
    img: "xjHAN2rZ7TjjP6aPB3k54MMmw.png",
    links: { linkedin: "https://www.linkedin.com/in/newtondavis/", x: "https://x.com/launchnoodles" },
    bio: "Finance and technology strategist with experience advising global telecommunications and mobility enterprises in Asia and South Americas.  Background in VC and private equity, with a focus on financial structuring, scaling technology businesses, and capital efficiency.",
  },
  {
    role: "Co-founder, Technology",
    name: "Tammo Depping",
    img: "CUDoXokkRYUGZCryTWtXRGg5KE.png",
    links: { linkedin: "https://www.linkedin.com/in/tammo-depping-71275ab9/" },
    bio: "Technology entrepreneur and seasoned software architect with decades of experience building bespoke enterprise systems. Has delivered mission-critical systems for leading transport, retail, and manufacturing companies worldwide.",
  },
];

const LinkedIn = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
    <path
      fill="#3b3b33"
      d="M16.668 0H1.329C.594 0 0 .58 0 1.297v15.402C0 17.416.594 18 1.329 18h15.339C17.402 18 18 17.416 18 16.703V1.297C18 .58 17.402 0 16.668 0ZM5.34 15.339H2.668V6.746H5.34Zm-1.336-9.763a1.547 1.547 0 1 1 0-3.094 1.547 1.547 0 0 1 0 3.094Zm11.335 9.763H12.67v-4.177c0-.995-.017-2.278-1.388-2.278-1.389 0-1.6 1.086-1.6 2.208v4.247H7.017V6.746h2.56v1.175h.035c.355-.675 1.227-1.389 2.524-1.389 2.703 0 3.203 1.779 3.203 4.092Z"
    />
  </svg>
);
const XIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
    <path fill="#3b3b33" d="M14.176.865h2.76l-6.03 6.892L18 17.134h-5.555l-4.35-5.687-4.978 5.687H.355l6.451-7.372L0 .865h5.696l3.932 5.199Zm-.968 14.618h1.529L4.865 2.43H3.224Z" />
  </svg>
);

function Part({ id, title, children, after }: { id: string; title: string; children: React.ReactNode; after?: "ci" | "sq" | "tri" }) {
  return (
    <>
      <div className="dpart" id={id} data-companion={`doctrine-${id}`}>
        <h3>{title}</h3>
        {children}
      </div>
      {after && (
        <div className="dspin" aria-hidden>
          <Spinner kind={after} base={110} step={8} glow={false} />
        </div>
      )}
    </>
  );
}

export function DoctrinePage() {
  return (
    <>
      <CenterHero
        id="doctrine-hero"
        eyebrow="The Janus Doctrine"
        title="The Guardian of Global Trade"
        sub="Synchronizing goods, money, and information."
        still="dKpGPq7gdu6qCbaYaRcABV5Xo8.png"
        video="m96IuNRb1PQtEYrRghU6iYIbno.mp4"
      />
      <section className="dintro">
        <div className="wrap dintro-row">
          <DoctrineToc sections={DOCTRINE_SECTIONS} />
          <div className="dbody">
            <Part id="north-star" title="Our North Star" after="ci">
              <p>Move freight &amp; money globally, without borders.</p>
            </Part>
            <Part id="mission" title="Our Mission" after="sq">
              <p>Make every shipment profitable for freight forwarders through unified operations and payments.</p>
            </Part>
            <Part id="origin" title="Our Origin" after="tri">
              <p>
                Global trade runs on physical movement, but its financial rails still depend on manual processes, fragmented data, and slow cross-border banking. Freight
                forwarders sit at the center of this tension. They are the connective tissue of global commerce, yet the tools around them remain shaped by past eras.
              </p>
              <p>
                For decades, technology has optimized ships, aircraft, trucks,  and warehouses. The financial layer beneath those movements has barely changed. Data stays
                trapped in documents, payments lag physical events, and capital moves slower than goods.
              </p>
              <p>We build Janus to change that.</p>
              <p>
                We started with documents because that is where trade actually begins. We are focused on building a platform that connects the critical elements that make
                global trade work: information, money, and goods.
              </p>
              <p>
                Not another TMS.
                <br />
                Not another lender.
                <br />
                <br />A financial operating system for freight.
              </p>
            </Part>
            <Part id="convictions" title="Our Convictions" after="ci">
              <p>We hold a small set of principles about how global trade should work.</p>
              <p>Freight forwarders and carriers form the operational backbone of global trade. They coordinate the physical movement of goods across borders, modes, and jurisdictions. </p>
              <p>
                <strong>Finance belongs inside operations, not beside them.</strong>
                <br />
                Forwarders should not juggle banks, FX desks, factoring firms, and spreadsheets to keep freight moving. Pricing, settlement, and capital should operate seamlessly.
              </p>
              <p>
                <strong>Capital should move at the speed of verified information.</strong>
                <br />
                Modern trade finance only works when shipment events, documents, and rates are captured as they occur and trusted across every party in the chain.
              </p>
              <p>
                <strong>Cash cycles should match physical cycles.</strong>
                <br />
                When goods move and work is complete, settlement should trigger automatically rather than weeks later through manual reconciliation.
              </p>
              <p>
                <strong>Trade demands global systems.</strong>
                <br />
                Pricing, settlement, and credit cannot stop at borders, banking hours, or correspondent networks. The infrastructure of commerce must operate continuously, across
                jurisdictions, and at scale.
              </p>
            </Part>
            <Part id="method" title="Our Method">
              <p>We build for operators.</p>
              <p>
                Janus is designed alongside freight forwarders and carriers. We start where trade actually happens: in rate sheets, shipment events, invoices, and documents
                moving through inboxes, files, and TMSs.
              </p>
              <p>That information is structured and verified. On top of this operational foundation sit three coordinated systems:</p>
              <p>
                <strong>Freight Intelligence</strong>
                <br />
                Rates and quotes embedded directly in workflows.
              </p>
              <p>
                <strong>Freight Settlement</strong>
                <br />
                Invoice audits to minimize revenue leakage.
              </p>
              <p>
                <strong>Freight Finance</strong>
                <br />
                Embedded payments and working capital released against verified freight activity and receivables.
              </p>
              <p>We build infrastructure that absorbs complexity in the background, moves data reliably across borders, settles funds with clarity, and unlocks liquidity without eroding margins.</p>
            </Part>
          </div>
        </div>
      </section>
      <section className="dteam" id="builders" data-companion="doctrine-builders">
        <div className="wrap">
          <h3 className="dteam-title reveal">The Builders</h3>
          <div className="dteam-grid">
            {BUILDERS.map((b, i) => (
              <article key={b.name} className="dperson reveal" data-companion={`founder-${i + 1}`}>
                <img src={IMG(b.img)} alt={b.name} />
                <p className="t-mono">{b.role}</p>
                <h4>{b.name}</h4>
                <div className="dsocial">
                  <a href={b.links.linkedin} target="_blank" rel="noreferrer" aria-label={`${b.name} on LinkedIn`}>
                    <LinkedIn />
                  </a>
                  {"x" in b.links && b.links.x && (
                    <a href={b.links.x} target="_blank" rel="noreferrer" aria-label={`${b.name} on X`}>
                      <XIcon />
                    </a>
                  )}
                </div>
                <p className="dbio">{b.bio}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
