"use client";

import { useEffect, useState } from "react";

/** Sticky contents list: the section in view is blue with a bar, as on janus.solutions/doctrine. */
export function DoctrineToc({ sections }: { sections: { id: string; title: string }[] }) {
  const [active, setActive] = useState(sections[0]!.id);
  useEffect(() => {
    const onScroll = () => {
      const line = window.innerHeight * 0.6;
      let current = sections[0]!.id;
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top < line) current = s.id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [sections]);
  return (
    <nav className="dtoc" data-companion="doctrine-toc" aria-label="Doctrine sections">
      {sections.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          className={active === s.id ? "active" : undefined}
          onClick={(e) => {
            e.preventDefault();
            const el = document.getElementById(s.id);
            if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 120, behavior: "smooth" });
          }}
        >
          {s.title}
        </a>
      ))}
    </nav>
  );
}
