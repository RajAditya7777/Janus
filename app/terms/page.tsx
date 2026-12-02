import type { Metadata } from "next";
import { SitePage } from "@/components/site/Page";
import { LegalPage } from "@/components/site/pages/Legal";
import { TERMS } from "@/lib/site/legal";

export const metadata: Metadata = { title: "Terms & Conditions - Janus" };

export default function Page() {
  return (
    <SitePage>
      <LegalPage id="terms" title="Terms & Conditions" blocks={TERMS} />
    </SitePage>
  );
}
