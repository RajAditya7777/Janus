import type { Metadata } from "next";
import { SitePage } from "@/components/site/Page";
import { DoctrinePage } from "@/components/site/pages/Doctrine";

export const metadata: Metadata = { title: "Doctrine - Janus" };

export default function Page() {
  return (
    <SitePage>
      <DoctrinePage />
    </SitePage>
  );
}
