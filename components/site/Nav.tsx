"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { openBooking } from "@/lib/site/booking";
import { IMG, Roll } from "./ui";

const LINKS = [
  { label: "Platform", href: "/platform", id: "nav-platform" },
  { label: "Integrations", href: "/integrations", id: "nav-integrations" },
  { label: "Doctrine", href: "/doctrine", id: "nav-doctrine" },
  { label: "For Investors", href: "/investors", id: "nav-investors" },
];

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const solid = scrolled || open;

  return (
    <>
      <header className={`nav${solid ? " scrolled" : ""}`}>
        <div className="wrap nav-inner">
          <Link href="/" className="nav-logo" aria-label="Janus home" data-companion="nav-logo">
            <img className="light" src={IMG("H1aeOeW9fywnJNNVlJFdkn86d6k.svg")} alt="Janus" />
            <img className="dark" src={IMG("xoWMJ18sKAL5A7XLA7HDE13B9yA.svg")} alt="" />
          </Link>
          <nav className="nav-links">
            {LINKS.map((l) => (
              <Link key={l.label} href={l.href} data-companion={l.id} className={pathname === l.href ? "current" : undefined}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="nav-right">
            <a
              href="#"
              role="button"
              className="btn-brand nav-cta t-mono"
              data-companion="nav-schedule-demo"
              onClick={(e) => {
                e.preventDefault();
                openBooking("dropdown");
              }}
            >
              <Roll>Schedule a Demo</Roll>
            </a>
            <button
              className="nav-burger"
              data-companion="nav-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              <svg width="20" height="14" viewBox="0 0 20 14" fill="none">
                {open ? (
                  <path d="M3 1l14 12M17 1 3 13" stroke="currentColor" strokeWidth="1.6" />
                ) : (
                  <path d="M1 1h18M1 7h18M1 13h18" stroke="currentColor" strokeWidth="1.6" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </header>
      {open && (
        <div className="mobile-menu">
          {LINKS.map((l) => (
            <Link key={l.label} href={l.href} data-companion={`${l.id}-m`} onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
