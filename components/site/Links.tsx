"use client";

import type { CSSProperties, ReactNode } from "react";
import { openBooking, type BookingMode } from "@/lib/site/booking";

/** A link-styled control that opens the demo calendar instead of navigating. */
export function BookingLink({
  mode = "modal",
  className,
  style,
  children,
  ...rest
}: { mode?: BookingMode; className?: string; style?: CSSProperties; children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <a
      href="#"
      role="button"
      className={className}
      style={style}
      onClick={(e) => {
        e.preventDefault();
        openBooking(mode);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
