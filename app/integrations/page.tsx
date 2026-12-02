import type { Metadata } from "next";
import { SitePage } from "@/components/site/Page";
import { IntegrationsPage } from "@/components/site/pages/Integrations";

export const metadata: Metadata = { title: "Integrations - Janus" };

export default function Page() {
  return (
    <SitePage>
      <IntegrationsPage />
    </SitePage>
  );
}
