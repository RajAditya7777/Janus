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

export function openBooking(mode: BookingMode = "modal") {
  window.dispatchEvent(new CustomEvent(BOOKING_EVENT, { detail: { mode } }));
}
export function closeBooking() {
  window.dispatchEvent(new CustomEvent(BOOKING_EVENT, { detail: { mode: null } }));
}
