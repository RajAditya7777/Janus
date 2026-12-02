import type { Metadata } from "next";
import { SitePage } from "@/components/site/Page";
import { PlatformPage } from "@/components/site/pages/Platform";

export const metadata: Metadata = { title: "Platform - Janus" };

export default function Page() {
  return (
    <SitePage>
      <PlatformPage />
    </SitePage>
  );
}
