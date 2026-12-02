"use client";

import { AlertTriangle, CheckCircle2, FileText, Info, XCircle } from "lucide-react";
import type { Card } from "@/lib/companion/actions";

/** Data cards rendered from server-built tool results (never from model text). */
export function DataCard({ card, light = false }: { card: Card; light?: boolean }) {
  const cls = light ? "pcard light" : "pcard";
  if (card.kind === "metrics") {
    return (
      <div className={cls}>
        <CardHead title={card.title} source={card.source} />
        <div className="pcard-metrics">
          {card.items.map((m) => (
            <div key={m.label} className={`pcard-metric tone-${m.tone}`}>
              <span>{m.label}</span>
              <b>{m.value}</b>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (card.kind === "list") {
    return (
      <div className={cls}>
        <CardHead title={card.title} source={card.source} />
        <ul className="pcard-list">
          {card.rows.map((r, i) => (
            <li key={i}>
              <div>
                <b>{r.left}</b>
                {r.sub && <span>{r.sub}</span>}
              </div>
              <em className={`tone-${r.tone}`}>{r.right}</em>
            </li>
          ))}
        </ul>
        {card.footnote && <p className="pcard-foot">{card.footnote}</p>}
      </div>
    );
  }
  const Icon = card.verdict?.tone === "good" ? CheckCircle2 : card.verdict?.tone === "bad" ? XCircle : card.verdict?.tone === "warn" ? AlertTriangle : Info;
  return (
    <div className={cls}>
      <div className="pcard-head">
        <span className="pcard-title">
          <FileText size={13} /> {card.title}
        </span>
        <span className="pcard-src doc">PDF</span>
      </div>
      <dl className="pcard-doc">
        {card.fields.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      {card.verdict && (
        <p className={`pcard-verdict tone-${card.verdict.tone}`}>
          <Icon size={14} /> {card.verdict.text}
        </p>
      )}
    </div>
  );
}

function CardHead({ title, source }: { title: string; source: "live" | "sample" }) {
  return (
    <div className="pcard-head">
      <span className="pcard-title">{title}</span>
      <span className={`pcard-src ${source}`}>{source === "live" ? "● Live · freight-mcp" : "Sample data"}</span>
    </div>
  );
}
