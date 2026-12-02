"use client";

import { useState } from "react";
import { useGuidedField } from "@/components/companion/CompanionProvider";
import { petReact } from "@/lib/companion/page-reactions";
import type { ElementId } from "@/lib/companion/registry";

/** One bordered field as on the live form; registered so the pet can guide (and, after a yes, fill) it. */
function Field({ id, name, placeholder, type = "text", required, area, value, onChange }: { id: ElementId; name: string; placeholder: string; type?: string; required?: boolean; area?: boolean; value: string; onChange(v: string): void }) {
  const guided = useGuidedField(id, value, onChange);
  return (
    <label className={`cfield${area ? " area" : ""}`} data-companion={id}>
      {area ? (
        <textarea name={name} placeholder={placeholder} value={value} onChange={(e) => guided(e.target.value)} />
      ) : (
        <input name={name} type={type} placeholder={placeholder} required={required} value={value} onChange={(e) => guided(e.target.value)} />
      )}
    </label>
  );
}

/**
 * "Looking for something more custom?" form. Same fields as janus.solutions/platform. In this clone
 * the request is kept in the browser (the live form posts to Framer's form backend).
 */
export function CustomForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [sent, setSent] = useState(false);

  if (sent)
    return (
      <p className="t-lead cform-done" data-companion="cf-form">
        Thank you, we&apos;ll be in touch soon.
      </p>
    );

  return (
    <form
      className="cform"
      data-companion="cf-form"
      onSubmit={(e) => {
        e.preventDefault();
        setSent(true);
        petReact("cheer", "Request sent!");
      }}
    >
      <Field id="cf-name" name="Full Name" placeholder="Full Name" required value={name} onChange={setName} />
      <Field id="cf-email" name="Email" placeholder="Email Address" type="email" required value={email} onChange={setEmail} />
      <Field id="cf-title" name="Job Title" placeholder="Job Title" value={title} onChange={setTitle} />
      <Field id="cf-company" name="Company Name" placeholder="Company Name" value={company} onChange={setCompany} />
      <Field id="cf-message" name="Message" area placeholder="Please share more details on your freight operations and what challenges you'd like to solve with the Janus." value={message} onChange={setMessage} />
      <label className="cconsent" data-companion="cf-consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>I agree to receive product updates from Janus.</span>
      </label>
      <button type="submit" className="btn-brand csubmit t-mono" data-companion="cf-submit">
        Submit
      </button>
    </form>
  );
}
