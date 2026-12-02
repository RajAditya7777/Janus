"use client";

import { useEffect, useState } from "react";

export const FAQS = [
  {
    q: "Does Janus replace my TMS? ",
    a: [
      "No. Janus works alongside your TMS.",
      "Janus covers the parts most TMS platforms struggle with: rate ingestion, quotation logic, booking prep, invoice matching, audits, and payments. It collects and structures this data, then feeds it into your TMS so operations teams stay in one system of record.",
      "That setup can also help reduce manual work and TMS-related service costs.",
    ],
  },
  {
    q: "Which TMSs does Janus support?",
    a: ["Janus can connect to any TMS.", "We already integrate with several systems listed on our Integrations page. If yours is not there, get in touch. We regularly build custom connectors, including for in-house systems."],
  },
  {
    q: "Can Janus process agent and co-loader rates?",
    a: ["Yes.", "Janus processes carrier rate sheets and agent and co-loader pricing. It classifies contract types, separates rate sources, and applies logic for each. This allows forwarders to leverage the full potential of their networks. "],
  },
  {
    q: "How long does it take to get started?",
    a: ["Many parts of Janus work out of the box. Deeper workflow integrations depend on the carriers, transport modes, and age of your systems.", "Modules can run independently, while end-to-end workflow setups take longer."],
  },
  {
    q: "Why does Janus partner with a limited number of forwarders for custom solutions each year?",
    a: [
      "We tailor automation to your business needs.",
      "We deliver software for freight forwarders globally, however we recognize some forwarders have specific flows that require special treatment. We take on a select number of those cases each year for bespoke solutions. ",
    ],
  },
];

/** FAQ accordion. The pet can open a question through the `janus:faq` event (it never clicks). */
export function Faq() {
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => setOpen((e as CustomEvent<{ index: number }>).detail.index);
    window.addEventListener("janus:faq", onOpen);
    return () => window.removeEventListener("janus:faq", onOpen);
  }, []);
  return (
    <div className="ifaq-list">
      {FAQS.map((f, i) => (
        <div key={i} className={`ifaq-item${open === i ? " open" : ""}`} data-companion={`faq-${i + 1}`}>
          <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
            <span>{f.q}</span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M8 1v13M2.5 8.5 8 14l5.5-5.5" stroke="#3b3b33" strokeWidth="1.4" />
            </svg>
          </button>
          <div className="ifaq-answer">
            <div>
              {f.a.map((p, k) => (
                <p key={k}>{p}</p>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
