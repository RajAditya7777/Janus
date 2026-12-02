"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MAIN = [
  { label: "Home", href: "/" },
  { label: "Platform", href: "/platform" },
  { label: "Integrations", href: "/integrations" },
  { label: "Manifesto", href: "/doctrine" },
  { label: "For Investors", href: "/investors" },
];
const LEGAL = [
  { label: "Terms", href: "/terms" },
  { label: "Privacy", href: "/privacy" },
  { label: "Imprint", href: "/imprint" },
];

/** Footer link lists; the page you are on is dimmed, as on the live site. */
export function FooterNav({ legal = false }: { legal?: boolean }) {
  const pathname = usePathname();
  const items = legal ? LEGAL : MAIN;
  return (
    <>
      {items.map((l) => (
        <Link key={l.href} href={l.href} className={pathname === l.href ? "current" : undefined}>
          {l.label}
        </Link>
      ))}
    </>
  );
}
