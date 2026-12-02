import type { Metadata } from "next";
import { SitePage } from "@/components/site/Page";
import { LegalPage } from "@/components/site/pages/Legal";
import { IMPRINT } from "@/lib/site/legal";

export const metadata: Metadata = { title: "Imprint - Janus" };

export default function Page() {
  return (
    <SitePage>
      <LegalPage id="imprint" title="Imprint" blocks={IMPRINT} />
    </SitePage>
  );
}
