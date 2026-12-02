"use client";

import { useEffect, useRef, useState } from "react";
import { BOOKING_EVENT, CAL_LINK, CAL_LINK_DROPDOWN, CAL_STEP_EVENT, type BookingMode, type CalStep } from "@/lib/site/booking";
import { calInline } from "@/lib/site/cal-embed";

/**
 * Renders the Cal.com booking exactly where the live site does: a 500×800 dropdown under the nav
 * button, or a full-screen dimmed pop-up with the calendar centred. Cal.com runs in an iframe from
 * app.cal.com; the visitor picks a day, a time and confirms there. Nothing is ever submitted for them.
 *
 * Cal.com posts progress messages (bookerReady, availabilityLoaded, __routeChanged, bookingSuccessful)
 * which are relayed as `janus:cal-step` so the pet can follow along. Invisible anchors over the
 * calendar's regions (day grid, times, name, email, confirm) give the pet something to point at.
 */
export function Booking() {
  const [mode, setMode] = useState<BookingMode | null>(null);
  const [step, setStep] = useState<CalStep>("ready");
  const [height, setHeight] = useState(570);
  const hostRef = useRef<HTMLDivElement>(null);
  const stepRef = useRef<CalStep>("ready");

  useEffect(() => {
    const onOpen = (e: Event) => {
      const m = (e as CustomEvent<{ mode: BookingMode | null }>).detail.mode;
      setMode(m);
      setStep("ready");
      stepRef.current = "ready";
      if (!m) window.dispatchEvent(new CustomEvent(CAL_STEP_EVENT, { detail: { step: "closed" } }));
    };
    window.addEventListener(BOOKING_EVENT, onOpen);
    return () => window.removeEventListener(BOOKING_EVENT, onOpen);
  }, []);

  // Cal.com → page: progress and size.
  useEffect(() => {
    if (!mode) return;
    const emit = (s: CalStep) => {
      if (stepRef.current === s) return;
      stepRef.current = s;
      setStep(s);
      window.dispatchEvent(new CustomEvent(CAL_STEP_EVENT, { detail: { step: s } }));
    };
    let readyAt = 0;
    const onMsg = (e: MessageEvent) => {
      if (!String(e.origin).endsWith("cal.com") || e.data?.originator !== "CAL") return;
      const type: string = e.data.type;
      if (type === "__dimensionChanged" && typeof e.data.data?.iframeHeight === "number") setHeight(Math.max(420, Math.min(e.data.data.iframeHeight, window.innerHeight - 40)));
      if (type === "bookerReady") {
        readyAt = performance.now();
        emit("ready");
      }
      // A day click refetches availability; the first load right after "bookerReady" is not a click.
      if (type === "availabilityLoaded" && readyAt && performance.now() - readyAt > 800 && stepRef.current === "ready") emit("date");
      if (type === "__routeChanged" && (stepRef.current === "date" || stepRef.current === "ready")) emit("form");
      if (type === "bookingSuccessful" || type === "bookingSuccessfulV2") emit("booked");
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [mode]);

  // Cal.com's own inline embed renders the calendar into the host element.
  useEffect(() => {
    if (!mode || !hostRef.current) return;
    hostRef.current.innerHTML = "";
    calInline(hostRef.current, mode === "dropdown" ? CAL_LINK_DROPDOWN : CAL_LINK, mode === "dropdown" ? "janusDropdown" : "janusModal");
  }, [mode]);

  // Escape and outside clicks close it, like the live site.
  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMode(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);
  useEffect(() => {
    if (mode === null) window.dispatchEvent(new CustomEvent(CAL_STEP_EVENT, { detail: { step: "closed" } }));
  }, [mode]);

  if (!mode) return null;

  if (mode === "dropdown") {
    return (
      <>
        <div className="cal-dropdown-backdrop" onMouseDown={() => setMode(null)} />
        <div className="cal-dropdown" role="dialog" aria-label="Schedule a demo" data-companion="cal-booking">
          <div ref={hostRef} className="cal-host" />
        </div>
      </>
    );
  }

  return (
    <div className="cal-modal" role="dialog" aria-label="Schedule a demo" onMouseDown={(e) => e.target === e.currentTarget && setMode(null)}>
      <div className="cal-modal-frame" style={{ minHeight: height }} data-companion="cal-booking">
        <div ref={hostRef} className="cal-host" />
        <CalAnchors step={step} height={height} />
      </div>
    </div>
  );
}

/**
 * Click-through anchors laid over the Cal.com layout (centred card, 1040 wide in the calendar view,
 * 760 wide in the details form), so the pet can point at "the days", "the times", "your name"…
 */
function CalAnchors({ step, height }: { step: CalStep; height: number }) {
  const form = step === "form" || step === "booked";
  const box = (id: string, left: number, top: number, width: number, h: number) => (
    <span key={id} className="cal-anchor" data-companion={id} style={{ left: `calc(50% + ${left}px)`, top, width, height: h }} aria-hidden />
  );
  // Offsets measured from the frame's top edge in Cal.com's layout (calendar view / details form).
  void height;
  return (
    <div className="cal-anchors">
      {!form && [box("cal-profile", -520, 22, 280, 230), box("cal-days", -239, 62, 480, 356), box("cal-times", 240, 52, 280, 44)]}
      {form && [box("cal-name", -18, 44, 377, 38), box("cal-email", -18, 114, 377, 38), box("cal-notes", -18, 184, 377, 78), box("cal-confirm", 276, 390, 82, 38)]}
    </div>
  );
}
