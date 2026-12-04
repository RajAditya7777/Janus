/**
 * How the pet reacts to what the visitor does on the page. Pure data → data, so it is testable
 * without a browser. Fed by DOM events on registered elements and by `petReact()` from page code.
 */

export const REACTIONS = ["wave", "hop", "spin", "wiggle", "cheer", "nod", "hearts", "flip", "chase", "bow", "stretch", "yawn", "scratch", "shake", "sniff", "look", "hi", "tap"] as const;
/** Tricks the pup does on its own when nobody needs it. */
export const IDLE_TRICKS: Reaction[] = ["hi", "chase", "bow", "scratch", "shake", "spin", "stretch", "yawn", "hearts", "sniff", "look", "hi"];
/** Tricks the pup no longer does on its own (kept for compatibility). */
export const RETIRED: Reaction[] = ["flip"];
export type Reaction = (typeof REACTIONS)[number];

export const PET_REACT_EVENT = "companion:react";

/** Page code calls this on outcomes (form sent, error…): the pet celebrates or winces. */
export function petReact(reaction: Reaction, quip?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PET_REACT_EVENT, { detail: { reaction, quip } }));
}

export interface PageEvent {
  id: string;
  kind: "input" | "click" | "change";
  value?: string;
}
export interface PetResponse {
  reaction: Reaction;
  quip?: string;
  /** Walk over to the control for a moment. */
  visit: boolean;
}

export function respondTo(e: PageEvent): PetResponse | null {
  if (e.kind !== "click") return null;
  switch (e.id) {
    case "nav-schedule-demo":
    case "cta-schedule-demo":
    case "hero-speak-team":
      return { reaction: "hop", quip: "Ooh, a demo!", visit: false };
    case "hero-see-how":
    case "customers-learn-more":
      return { reaction: "nod", quip: "Good pick", visit: false };
    case "tab-intelligence":
      return { reaction: "nod", quip: "Rates & quotes", visit: true };
    case "tab-settlement":
      return { reaction: "wiggle", quip: "No more overcharges", visit: true };
    case "tab-finance":
      return { reaction: "hi", quip: "Cash, faster!", visit: true };
    case "feature-rates":
    case "feature-quotes":
    case "feature-shipments":
      return { reaction: "wave", visit: true };
    case "product-intelligence":
    case "product-settlement":
    case "product-finance":
      return { reaction: "nod", visit: true };
    case "integrations":
      return { reaction: "spin", quip: "Plugs into everything", visit: false };
    default:
      return null;
  }
}
