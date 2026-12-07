"use client";

/**
 * The demo booking, as on janus.solutions: a Cal.com calendar, either in a dropdown under the nav
 * "Schedule a Demo" button or in a centred pop-up ("Schedule Demo", "Speak with our team").
 * Any component (and the pet) opens it through these helpers.
 */

export type BookingMode = "dropdown" | "modal";

/** The links the live site embeds. Override with NEXT_PUBLIC_CAL_LINK (and _DROPDOWN). */
export const CAL_LINK = process.env.NEXT_PUBLIC_CAL_LINK || "newton-davis-vmmu27/15min";
export const CAL_LINK_DROPDOWN = process.env.NEXT_PUBLIC_CAL_LINK_DROPDOWN || "framer-placeholder/default";

export const calEmbedUrl = (link: string) => `https://app.cal.com/${link}/embed?layout=month_view&theme=auto&embedType=inline&embed=`;

export const BOOKING_EVENT = "janus:booking";
/** Steps the calendar reports back: calendar shown, day picked, time picked (form shown), booked. */
export const CAL_STEP_EVENT = "janus:cal-step";
export type CalStep = "ready" | "date" | "form" | "booked" | "closed";

/**
 * The pet "clicks" inside the calendar by reloading it with Cal.com's own prefill parameters (the
 * calendar lives in a cross-origin iframe, so nothing inside it can be clicked from the page):
 * a day (date), a time (slot, a UTC instant) and the visitor's details. Confirm is never pre-pressed.
 */
export const CAL_DRIVE_EVENT = "janus:cal-drive";
export interface CalPrefill {
  date?: string;
  slot?: string;
  name?: string;
  email?: string;
  notes?: string;
  /** Set once the pet has booked it for the visitor: a "you're booked" card covers the calendar. */
  confirmed?: string;
  /** Reload the real form with the typed details (when the visitor has to press Confirm themselves). */
  sync?: boolean;
}
export function driveBooking(patch: CalPrefill | "reset") {
  window.dispatchEvent(new CustomEvent(CAL_DRIVE_EVENT, { detail: patch }));
}

/**
 * Where the pet should walk and tap inside the calendar: a day (with how many months ahead of the one
 * shown, so it taps the next-month arrow first) and which of the day's times. Anchors appear for it.
 */
export const CAL_POINT_EVENT = "janus:cal-point";
export interface CalPoint {
  date?: string;
  monthsAhead?: number;
  slotIndex?: number;
  /** The pet has tapped it: a ring stays on the day / time so the choice is plainly visible. */
  picked?: boolean;
}
export function pointCalendar(p: CalPoint) {
  window.dispatchEvent(new CustomEvent(CAL_POINT_EVENT, { detail: p }));
}

/** The visitor clicked in the calendar themselves and told the pet so ("done"): move the calendar's step on. */
export const CAL_ASSUME_EVENT = "janus:cal-assume";
export function assumeCalStep(step: CalStep) {
  window.dispatchEvent(new CustomEvent(CAL_ASSUME_EVENT, { detail: { step } }));
}

/** Whether the calendar inside the pop-up has finished loading (set by <Booking/>). */
let calReady = false;
export const setCalReady = (v: boolean) => {
  calReady = v;
};
export const isCalReady = () => calReady;

export function openBooking(mode: BookingMode = "modal") {
  window.dispatchEvent(new CustomEvent(BOOKING_EVENT, { detail: { mode } }));
}
export function closeBooking() {
  window.dispatchEvent(new CustomEvent(BOOKING_EVENT, { detail: { mode: null } }));
}
