import type { Metadata } from "next";
import { SitePage } from "@/components/site/Page";
import { LegalPage } from "@/components/site/pages/Legal";
import { PRIVACY } from "@/lib/site/legal";

export const metadata: Metadata = { title: "Privacy Policy - Janus" };

export default function Page() {
  return (
    <SitePage>
      <LegalPage id="privacy" title="Privacy Policy" blocks={PRIVACY} />
    </SitePage>
  );
}
