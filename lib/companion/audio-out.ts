"use client";

/** True once the visitor has clicked/tapped/typed on the page: only then may a page play sound. */
export function pageActivated(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : true;
}
