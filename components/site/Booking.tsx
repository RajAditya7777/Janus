"use client";

import { useEffect, useRef, useState } from "react";
import { BOOKING_EVENT, setCalReady, CAL_ASSUME_EVENT, CAL_DRIVE_EVENT, CAL_POINT_EVENT, type CalPoint, CAL_LINK, CAL_LINK_DROPDOWN, CAL_STEP_EVENT, type BookingMode, type CalPrefill, type CalStep } from "@/lib/site/booking";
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
  // What the pet has chosen by voice so far. Cal.com opens straight on that day / time / details.
  const [prefill, setPrefill] = useState<CalPrefill>({});
  const floorRef = useRef<CalStep | null>(null);
  // Name, email and notes are typed over the form by the pup (no reload, so the calendar never blinks);
  // the real form is only reloaded with them when the visitor has to press Confirm themselves (`sync`).
  const prefillRef = useRef<CalPrefill>({});
  prefillRef.current = prefill;
  const [syncTick, setSyncTick] = useState(0);
  const [synced, setSynced] = useState(false);
  // Where the pet is about to tap (a day, a time): invisible anchors are laid there.
  const [point, setPoint] = useState<CalPoint>({});
  // Cal.com's layout shrinks with the pop-up's width, so the anchors follow the measured width.
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(1152);

  useEffect(() => {
    const onPoint = (e: Event) => setPoint((e as CustomEvent<CalPoint>).detail);
    window.addEventListener(CAL_POINT_EVENT, onPoint);
    return () => window.removeEventListener(CAL_POINT_EVENT, onPoint);
  }, []);

  useEffect(() => {
    const onDrive = (e: Event) => {
      const patch = (e as CustomEvent<CalPrefill | "reset">).detail;
      if (patch !== "reset" && patch.sync) {
        setSynced(true);
        setSyncTick((n) => n + 1);
        return;
      }
      if (patch === "reset") setSynced(false);
      setPrefill((p) => (patch === "reset" ? {} : { ...p, ...patch }));
    };
    window.addEventListener(CAL_DRIVE_EVENT, onDrive);
    return () => window.removeEventListener(CAL_DRIVE_EVENT, onDrive);
  }, []);
  // A reloaded calendar must not fall back to "ready": it opens on the step the pet drove it to.
  floorRef.current = prefill.slot ? "form" : prefill.date ? "date" : null;

  useEffect(() => {
    const onOpen = (e: Event) => {
      const m = (e as CustomEvent<{ mode: BookingMode | null }>).detail.mode;
      setMode(m);
      setCalReady(false);
      setPrefill({});
      setSynced(false);
      setPoint({});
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
      // A fresh load of the calendar (the pet reloads it on a day or time): it reports a route
      // change while starting up, which is not the visitor picking a time.
      if (type === "__iframeReady") {
        readyAt = 0;
        setCalReady(false);
      }
      if (type === "bookerReady") {
        readyAt = performance.now();
        setCalReady(true);
        emit(floorRef.current ?? "ready");
      }
      // Cal.com fetches availability on its own now and then, so that alone proves nothing. The first
      // route change after it is ready is the visitor clicking a day. Later ones (another day, a time)
      // can't be told apart from the messages, so the pet asks the visitor to say "done" instead.
      // Clicking a day changes the route once; clicking a time then changes it again and opens the
      // details form. (Seen in the embed's own messages.) Telling them apart lets the pet follow the
      // visitor's own clicks instead of waiting for them to say "done".
      if (type === "__routeChanged" && readyAt) {
        if (stepRef.current === "ready") emit("date");
        else if (stepRef.current === "date") emit("form");
      }
      if (type === "bookingSuccessful" || type === "bookingSuccessfulV2") emit("booked");
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [mode]);

  // The pet was told the visitor picked a time themselves: show the details-form anchors.
  useEffect(() => {
    const onAssume = (e: Event) => {
      const step = (e as CustomEvent<{ step: CalStep }>).detail.step;
      stepRef.current = step;
      setStep(step);
      window.dispatchEvent(new CustomEvent(CAL_STEP_EVENT, { detail: { step } }));
    };
    window.addEventListener(CAL_ASSUME_EVENT, onAssume);
    return () => window.removeEventListener(CAL_ASSUME_EVENT, onAssume);
  }, []);

  // Cal.com's own inline embed renders the calendar into the host element.
  useEffect(() => {
    if (!mode || !hostRef.current) return;
    hostRef.current.innerHTML = "";
    const extra: Record<string, string> = {};
    const pf = prefillRef.current;
    if (pf.date) {
      extra.date = pf.date;
      extra.month = pf.date.slice(0, 7);
    }
    if (pf.slot) extra.slot = pf.slot;
    // Only a sync reload carries the typed details into the real form.
    if (synced) {
      if (pf.name) extra.name = pf.name;
      if (pf.email) extra.email = pf.email;
      if (pf.notes) extra.notes = pf.notes;
    }
    setCalReady(false);
    calInline(hostRef.current, mode === "dropdown" ? CAL_LINK_DROPDOWN : CAL_LINK, mode === "dropdown" ? "janusDropdown" : "janusModal", extra);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, prefill.date, prefill.slot, syncTick]);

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

  const modal = mode === "modal";
  useEffect(() => {
    const node = frameRef.current;
    if (!modal || !node) return;
    const ro = new ResizeObserver(() => setFrameW(node.getBoundingClientRect().width));
    ro.observe(node);
    setFrameW(node.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, [modal]);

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
      <div ref={frameRef} className="cal-modal-frame" style={{ minHeight: height }} data-companion="cal-booking">
        <div ref={hostRef} className="cal-host" />
        <CalAnchors step={step} height={height} point={point} frameW={frameW} typed={synced ? {} : { name: prefill.name, email: prefill.email, notes: prefill.notes }} />
        {prefill.confirmed && (
          <div className="cal-confirmed" role="status">
            <b>You&apos;re booked!</b>
            <span>{prefill.confirmed}</span>
            <small>A calendar invite is on its way to your email.</small>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Click-through anchors laid over the Cal.com layout (centred card, 1040 wide in the calendar view,
 * 760 wide in the details form), so the pet can point at "the days", "the times", "your name"…
 */
function CalAnchors({ step, height, point, frameW, typed }: { step: CalStep; height: number; point: CalPoint; frameW: number; typed: { name?: string; email?: string; notes?: string } }) {
  const form = step === "form" || step === "booked";
  const box = (id: string, left: number, top: number, width: number, h: number) => (
    <span key={id} className="cal-anchor" data-companion={id} style={{ left: `calc(50% + ${left}px)`, top, width, height: h }} aria-hidden />
  );
  void height;
  // Month view: profile | days | times. The card is 1040 wide at most; the day grid is centred and its
  // cells shrink with the pop-up (measured: 65px apart at 1152 wide, 36px at 819 wide).
  const card = Math.min(1040, frameW - 56);
  const pitch = Math.max(26, Math.min(65.2, 65.2 + (frameW - 1152) * 0.0871));
  const cellBox = (date: string) => {
    const [y, m, d] = date.split("-").map(Number) as [number, number, number];
    const idx = new Date(y, m - 1, 1).getDay() + d - 1;
    const size = pitch * 0.8;
    return { left: ((idx % 7) - 3) * pitch - size / 2, top: 128 + Math.floor(idx / 7) * pitch * 0.98 - size / 2, size };
  };
  const timesLeft = card / 2 - 280;
  const cell = point.date ? cellBox(point.date) : null;
  return (
    <div className="cal-anchors">
      {!form && [box("cal-profile", -card / 2, 22, 280, 230), box("cal-days", -pitch * 3.5, 62, pitch * 7, pitch * 5.4), box("cal-times", timesLeft, 52 + (point.slotIndex ?? 0) * 50, 280, 44)]}
      {!form && cell && box("cal-date-cell", cell.left, cell.top, cell.size, cell.size)}
      {!form && point.picked && cell && <span key="ring-day" className="cal-ring" style={{ left: `calc(50% + ${cell.left}px)`, top: cell.top, width: cell.size, height: cell.size, borderRadius: 999 }} aria-hidden />}
      {!form && point.picked && point.slotIndex !== undefined && <span key="ring-time" className="cal-ring" style={{ left: `calc(50% + ${timesLeft}px)`, top: 52 + point.slotIndex * 50, width: 280, height: 44 }} aria-hidden />}
      {!form && (point.monthsAhead ?? 0) > 0 && box("cal-next-month", pitch * 3.5 - 38, 17, 28, 28)}
      {form && [box("cal-name", -18, 44, 377, 38), box("cal-email", -18, 114, 377, 38), box("cal-notes", -18, 184, 377, 78), box("cal-confirm", 276, 390, 82, 38)]}
      {form && step === "form" && (
        <>
          {typed.name && <TypedText key={`n${typed.name}`} text={typed.name} left={-18} top={44} width={377} height={38} />}
          {typed.email && <TypedText key={`e${typed.email}`} text={typed.email} left={-18} top={114} width={377} height={38} />}
          {typed.notes && <TypedText key={`t${typed.notes}`} text={typed.notes} left={-18} top={184} width={377} height={78} multiline />}
        </>
      )}
    </div>
  );
}

/** Text typed into a form field letter by letter, as if the visitor were typing it (the field itself is inside Cal.com's frame). */
function TypedText({ text, left, top, width, height, multiline }: { text: string; left: number; top: number; width: number; height: number; multiline?: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    // About a second whatever the length.
    const step = Math.max(1, Math.ceil(text.length / 28));
    const id = setInterval(() => setN((v) => (v + step >= text.length ? (clearInterval(id), text.length) : v + step)), 36);
    return () => clearInterval(id);
  }, [text]);
  return (
    <span className={`cal-typed${multiline ? " multi" : ""}`} style={{ left: `calc(50% + ${left}px)`, top, width, height }} aria-hidden>
      {text.slice(0, n)}
      {n < text.length && <i className="cal-caret" />}
    </span>
  );
}
