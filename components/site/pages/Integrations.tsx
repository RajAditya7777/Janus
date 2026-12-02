import { CenterHero } from "../Page";
import { Eyebrow, IMG } from "../ui";
import { Faq } from "./Faq";

type Logo = [name: string, img: string, framed?: boolean];

const GROUPS: { id: string; title: string; tag: string; lead: React.ReactNode; logos: Logo[] }[] = [
  {
    id: "int-systems",
    title: "Systems",
    tag: "System",
    lead: "Integrates to leading TMS and core systems, keeping your shipments, customers and finances synced.",
    logos: [
      ["Descartes", "RltURBcOSpKsEFX0l7zkPayvPA8.jpeg"],
      ["XERO", "2Vfq1hWENcs4YYJeOAse6t2tk0.jpeg"],
      ["Hubspot", "L2z5ZoohKMJOuheLGukt0H2IQ.jpeg"],
      ["Cargosoft", "1rq41uMghPDpFNd9lgpnLjhZRVk.jpg"],
      ["Cargowise", "jS1MdUM6mhwnqMMe26pkcq2tpDs.jpeg", true],
      ["SAP", "n9y76RaCkQvWG0M3o620mHgGK4.jpeg", true],
      ["Logistaas", "sx90U2V8osSR7D8cv9c8nRAnOvQ.jpeg", true],
    ],
  },
  {
    id: "int-documents",
    title: "Documents",
    tag: "Document",
    lead: (
      <>
        <strong>Janus ingests every freight document and format:</strong> packing lists, carrier and commercial invoices, debit notes, manifests, HBLs and MBLs, and PODs
        are processed directly from email, files, and APIs.
      </>
    ),
    logos: [
      ["Outlook", "7tWPBpuqwjA42V4FzIRBhnacM.png", true],
      ["XML", "pdXAV3y3U3AKWPTgUehE8gGZTw.png", true],
      ["Images", "twguUmpbHXPAA5Z03Wc9vpmYRs.png", true],
      ["Gmail", "YLRtFmjdRoy8bcX2pZjuNGOGw2w.jpg", true],
      ["Excel", "6cbHC3qpfS8LaLAXIbUlIDoFDU.png", true],
      ["PDF", "Xp19U0jRamkU7X7F8k24xlUGZ4.png", true],
    ],
  },
  {
    id: "int-carriers",
    title: "Carriers",
    tag: "Carrier",
    lead: "Janus integrates with major ocean carriers to retrieve spot market rates and real-time shipment events, assuring all your shipments and operations are in sync.",
    logos: [
      ["ZIM", "RtwZiTrzSHz1N4Ee7bFKrc0g.png", true],
      ["Evergreen", "NwJNNTb6mBuRr6rlloG6uRwPXg.jpeg", true],
      ["Cosco", "Zs2qO7QQEzY54we71ogjH1EOf8.jpeg", true],
      ["MSC", "406YyAkWNN6W0PyEzmetaAMh7c.jpg", true],
      ["Maersk", "7haYEOSahALsaIpKZU8ZwFvKE.png", true],
      ["Yang Ming", "1uqdChrsTa7sh9qxR6gwbyHGb3k.jpeg", true],
      ["ONE", "kInIlVgp6CUuJZ2WaXzyXMbjSzE.jpeg", true],
      ["CMA CGM", "BkLirGCB45Tnvha4Vnp1go35Ams.jpeg", true],
      ["HMM", "Dw6xrMjwq58jhToWEKAXMLJKJBk.jpeg", true],
      ["Happag Lloyd", "9Bj5lYD3XHr07IwgZ496cxfx4W0.png", true],
    ],
  },
];

export function IntegrationsPage() {
  return (
    <>
      <CenterHero
        id="integrations-hero"
        eyebrow="Integrations"
        title="Unified Infrastructure"
        sub="Janus integrates with the tools you already use, connecting your entire workflow."
        still="IHAObpDn1Irfnv56CZsAkKEFI4.png"
        video="HSWk0T9XyDBNMI3YYIKLWrN1fgI.mp4"
      />
      <section className="ilist">
        {GROUPS.map((g) => (
          <div key={g.id} className="igroup" data-companion={g.id}>
            <h2 className="t-h2 light reveal">{g.title}</h2>
            <p className="t-lead reveal">{g.lead}</p>
            <div className="igrid">
              {g.logos.map(([name, img, framed]) => (
                <div key={name} className="icard reveal" data-companion={`logo-${name.toLowerCase().replace(/\s+/g, "-")}`}>
                  <img className={framed ? "framed" : undefined} src={IMG(img)} alt="" />
                  <span className="itag t-mono">{g.tag}</span>
                  <span className="iname">{name}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
      <section className="ifaq" data-companion="int-faq">
        <div className="wrap ifaq-row">
          <div className="ifaq-head reveal">
            <Eyebrow>Help &amp; Support</Eyebrow>
            <h2 className="t-h2 light">Frequently  Asked Questions</h2>
            <p className="t-lead">If you don’t see your question here, we’re always available to help. Get in touch to discuss your needs, explore opportunities, or clarify how we work.</p>
          </div>
          <Faq />
        </div>
      </section>
    </>
  );
}
