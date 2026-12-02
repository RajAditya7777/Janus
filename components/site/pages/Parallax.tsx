"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/**
 * Moves its content by `speed × (distance from the viewport centre)` while scrolling, like the
 * Framer scroll effects on the live site. Transform only, so it never affects layout.
 */
export function Parallax({ speed, className, style, children }: { speed: number; className?: string; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !speed || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.parentElement!.getBoundingClientRect();
      const fromCentre = r.top + r.height / 2 - window.innerHeight / 2;
      const inner = el.firstElementChild as HTMLElement | null;
      if (inner) inner.style.transform = `translate3d(0, ${(fromCentre * speed).toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [speed]);
  return (
    <div ref={ref} className={className} style={style}>
      {children}
    </div>
  );
}
