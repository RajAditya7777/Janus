import type { Metadata } from "next";
import "./globals.css";
import "./pages.css";
import "@/components/companion/companion.css";
import { CompanionProvider } from "@/components/companion/CompanionProvider";
import { CompanionPanel } from "@/components/companion/Panel";
import { PetLayer } from "@/components/companion/PetLayer";
import { Booking } from "@/components/site/Booking";

export const metadata: Metadata = {
  title: "Janus - The Financial OS for Global Freight",
  description:
    "Janus is the platform bridging freight intelligence, settlement, and finance for global forwarders and carriers.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/reckless-book.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/monument-mono.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/monument-regular.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>
        <CompanionProvider>
          {children}
          <Booking />
          <CompanionPanel />
          <PetLayer />
        </CompanionProvider>
      </body>
    </html>
  );
}
