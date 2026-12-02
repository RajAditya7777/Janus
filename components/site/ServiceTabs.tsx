"use client";

import { useState } from "react";
import { ArrowLink, IMG } from "./ui";

const TABS = [
  { id: "tab-intelligence", label: "Freight Intelligence", icon: "Omu66C8Kaa2HqoHvkeJKxBVHcmY.png" },
  { id: "tab-settlement", label: "Freight Settlement", icon: "zTZIxl2PL4Rh3SmGzO0Mo5eOrXo.png" },
  { id: "tab-finance", label: "Freight Finance", icon: "WAOz1gN8ptMYRwakIEP0URJn8.png" },
];

const FEATURES = [
  {
    id: "feature-rates",
    title: "Rates",
    kicker: "Eliminate chaos. Create a single source of truth.",
    body: "Centralized access to FCL, LCL, NAC, FAK, and spot rates. Janus extracts rates and surcharges from emails, PDFs, images, Excel files, and freight platforms.",
    diagram: "YKvq5Pap0do7JmBLjeSL6rq7le4.png",
    icon: "XQYBU1zkLaKjL60XPBA7U6jJA.png",
  },
  {
    id: "feature-quotes",
    title: "Quotes",
    kicker: "Fast quotes. Protected margins.",
    body: "Quotes are generated instantly with full margin visibility. Faster RFQ responses, higher quote-to-book conversion, and consistent margin protection.",
    diagram: "wNlIoQBU8FIlDKgHNlHRwnzGopY.png",
    icon: "H3YkcVZAR22DOl9kkbaKBGIcJiA.png",
  },
  {
    id: "feature-shipments",
    title: "Shipments",
    kicker: "From quote to shipment without friction.",
    body: "Janus automates order entry from carrier bookings and shipping advices. All shipment data stays synchronized across workflows and your TMS.",
    diagram: "dKuAyNS9s9DUmdC4bQrhuhZ20XA.png",
    icon: "uNGRQcJm7OuhoxDQABLoyBK5g.png",
  },
];

export function ServiceTabs() {
  // The live site only ships Freight Intelligence content; the tabs switch the
  // active state exactly like the original and keep the same feature list.
  const [active, setActive] = useState(0);
  return (
    <>
      <div className="tabs" role="tablist">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === i}
            className={`tab${active === i ? " active" : ""}`}
            onClick={() => setActive(i)}
            data-companion={t.id}
          >
            <img src={IMG(t.icon)} alt="" />
            {t.label}
          </button>
        ))}
      </div>
      <div className="features">
        {FEATURES.map((f) => (
          <article key={f.id} className="feature" data-companion={f.id}>
            <div className="feature-diagram">
              <img src={IMG(f.diagram)} alt="" />
            </div>
            <div>
              <img className="feature-icon" src={IMG(f.icon)} alt="" />
              <h3>{f.title}</h3>
              <p className="t-mono">{f.kicker}</p>
              <p className="body">{f.body}</p>
              <ArrowLink href="#" color="#fff">
                Learn More
              </ArrowLink>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
