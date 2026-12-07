"use client";

import { useEffect } from "react";

/**
 * Page-level scroll effects copied from the live site:
 * - `.reveal` blocks fade in as they enter the viewport;
 * - the blue arc glows grow with scroll (hero: 48 -> 416px over the hero's
 *   height; below "Work": 48 -> 256px as it rises through the viewport).
 */
export function Reveal() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>(".reveal");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    els.forEach((el) => io.observe(el));

    // Background videos only play while they are on screen: off-screen ones are paused, which frees
    // the video decoders (a big part of the idle CPU and memory on small machines).
    const videos = Array.from(document.querySelectorAll<HTMLVideoElement>("video"));
    const vio = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = e.target as HTMLVideoElement;
          if (e.isIntersecting) void v.play().catch(() => {});
          else v.pause();
        }
      },
      { rootMargin: "120px 0px" },
    );
    videos.forEach((v) => vio.observe(v));

    const hero = document.querySelector<HTMLElement>('[data-glow="hero"]');
    const enter = document.querySelector<HTMLElement>('[data-glow="enter"]');
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      if (hero) {
        const h = hero.parentElement!.offsetHeight || vh;
        const p = Math.min(1, Math.max(0, window.scrollY / h));
        hero.style.setProperty("--glow-h", `${48 + 368 * p}px`);
      }
      if (enter) {
        const top = enter.getBoundingClientRect().top;
        const start = vh * 0.9;
        const p = Math.min(1, Math.max(0, (start - top) / start));
        enter.style.setProperty("--glow-h", `${48 + 208 * p}px`);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      io.disconnect();
      vio.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
