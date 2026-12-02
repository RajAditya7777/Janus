import type { ReactNode } from "react";
import { Nav } from "./Nav";
import { Reveal } from "./Reveal";
import { Cta, Footer } from "./Sections";
import { Eyebrow, GridLines, IMG } from "./ui";

/** Every inner page: nav, content, the shared "Get Started" CTA and the footer. */
export function SitePage({ children }: { children: ReactNode }) {
  return (
    <>
      <Nav />
      <main>
        {children}
        <Cta />
      </main>
      <Footer />
      <Reveal />
    </>
  );
}

/**
 * The 648px dark hero used by Integrations, Doctrine and the legal pages: a still frame, the
 * texture overlay and a looping video, with a centred eyebrow, title and subtitle.
 */
export function CenterHero({ eyebrow, title, sub, still, video, id }: { eyebrow: string; title: string; sub: string; still: string; video: string; id: string }) {
  return (
    <section className="page-hero" data-companion={id}>
      <div className="hero-media" aria-hidden>
        <img src={IMG(still)} alt="" />
        <img src={IMG("TGJesZK2225vuaurr9SZfAVeFlQ.png")} alt="" />
        <video src={`/videos/${video}`} autoPlay muted loop playsInline />
      </div>
      <div className="page-hero-content reveal">
        <Eyebrow color="#fff">{eyebrow}</Eyebrow>
        <h1 className="t-h1">{title}</h1>
        <p className="t-lead">{sub}</p>
      </div>
    </section>
  );
}

export { GridLines };
