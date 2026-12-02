import type { Metadata } from "next";
import { SitePage } from "@/components/site/Page";
import { InvestorsPage } from "@/components/site/pages/Investors";

export const metadata: Metadata = { title: "For Investors - Janus" };

export default function Page() {
  return (
    <SitePage>
      <InvestorsPage />
    </SitePage>
  );
}
