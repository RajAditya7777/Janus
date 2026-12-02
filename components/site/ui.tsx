import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import type { BookingMode } from "@/lib/site/booking";
import { BookingLink } from "./Links";

export const IMG = (name: string) => `/images/${name}`;

/** `[ TEXT ]` mono eyebrow label used above every section title. */
export function Eyebrow({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <div className="eyebrow t-mono" style={{ color }}>
      <span>[</span>
      <span>{children}</span>
      <span>]</span>
    </div>
  );
}

/** Text that rolls up to a second copy on hover (Framer "Brand" button effect). */
export function Roll({ children }: { children: ReactNode }) {
  return (
    <span className="roll">
      <span>{children}</span>
      <span aria-hidden>{children}</span>
    </span>
  );
}

export function Arrow({ className }: { className?: string }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path d="M1 7h12M7.5 1.5 13 7l-5.5 5.5" stroke="#fff" strokeWidth="1.3" strokeLinecap="square" />
    </svg>
  );
}

export function CircleArrow() {
  return (
    <span className="circle-btn">
      <Arrow className="a1" />
      <Arrow className="a2" />
    </span>
  );
}

/** Blue circle + mono label link ("LEARN MORE", "SCHEDULE DEMO"). */
export function ArrowLink({
  href = "#",
  booking,
  children,
  color,
  style,
  ...rest
}: {
  href?: string;
  /** Open the demo calendar instead of navigating. */
  booking?: BookingMode;
  children: ReactNode;
  color?: string;
  style?: CSSProperties;
} & Record<`data-${string}`, string>) {
  const inner = (
    <>
      <CircleArrow />
      <Roll>{children}</Roll>
    </>
  );
  if (booking)
    return (
      <BookingLink mode={booking} className="arrow-link t-mono" style={{ color, ...style }} {...rest}>
        {inner}
      </BookingLink>
    );
  if (href.startsWith("/"))
    return (
      <Link href={href} className="arrow-link t-mono" style={{ color, ...style }} {...rest}>
        {inner}
      </Link>
    );
  return (
    <a href={href} className="arrow-link t-mono" style={{ color, ...style }} {...rest}>
      {inner}
    </a>
  );
}

export function GridLines() {
  return (
    <div className="grid-lines" aria-hidden>
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

type ShapeKind = "sq" | "ci" | "tri";

/**
 * Ten nested wireframe shapes spinning in 3D, each trailing the previous by
 * 18deg (0.2s at 90deg/s) with fading opacity: the live site's "Asset" component.
 */
export function Spinner({
  kind,
  base,
  step,
  phase = 0,
  glow = true,
}: {
  kind: ShapeKind;
  base: number;
  step: number;
  phase?: number;
  glow?: boolean;
}) {
  return (
    <div className="spinner" aria-hidden>
      {glow && <div className="spinner-glow" />}
      {Array.from({ length: 10 }, (_, i) => {
        const size = base + step * i;
        const style: CSSProperties = {
          width: size,
          height: size,
          opacity: 1 - i * 0.1,
          animationDelay: `${-(4 - 0.2 * i) - phase}s`,
        };
        if (kind === "tri") {
          return (
            <svg key={i} className="shape" style={style} viewBox={`0 0 ${size} ${size}`} fill="none">
              <polygon
                points={`${size / 2},0 0,${size} ${size},${size}`}
                stroke="#358bfb"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          );
        }
        return <div key={i} className={`shape ${kind}`} style={style} />;
      })}
    </div>
  );
}
