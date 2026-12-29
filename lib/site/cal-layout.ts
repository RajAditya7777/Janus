/**
 * Where things are inside the Cal.com calendar. It is a cross-origin iframe, so the page can't ask it;
 * these numbers were measured in the real calendar at window widths from 720 to 1480 px. Every `left` is
 * relative to the middle of the pop-up, every `top` to its top edge.
 */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const parts = (s: string) => s.split("-").map(Number) as [number, number, number];

/**
 * The days Cal.com shows for a month, in order; null is an empty cell. From the 15th on, the current month
 * leaves out its first week (it starts on the 8th) and goes on into the next month for one to two weeks.
 */
export function calGrid(month: string, today: string): (string | null)[] {
  const [y, m] = parts(month);
  const [ty, tm, td] = parts(today);
  const total = new Date(y, m, 0).getDate();
  const late = y === ty && m === tm && td >= 15;
  const from = late ? 8 : 1;
  const cells: (string | null)[] = Array(new Date(y, m - 1, from).getDay()).fill(null);
  for (let d = from; d <= total; d++) cells.push(`${y}-${pad(m)}-${pad(d)}`);
  if (late) {
    const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1];
    const extra = 7 - (cells.length % 7) + 7;
    for (let d = 1; d <= extra; d++) cells.push(`${ny}-${pad(nm)}-${pad(d)}`);
  }
  return cells;
}

/** Is this day on screen while the calendar shows `month`? */
export const calShowsDay = (date: string, month: string, today: string) => calGrid(month, today).includes(date);

export function calLayout(frameW: number) {
  // Three columns (profile, days, times), wide or narrow; below 800 px everything is stacked.
  const wide = frameW >= 1024;
  const stacked = frameW < 800;
  const card = stacked ? frameW : Math.min(wide ? 1040 : 960, frameW);
  const size = stacked ? (frameW - 64) / 7 : wide ? 59.3 : 36.3 + (card - 800) * 0.1427;
  const pitch = size + 4;
  const left = stacked ? -card / 2 + 20 : -card / 2 + (wide ? 301 : 261);
  const top = stacked ? 343 : 101;
  const formLeft = stacked ? -card / 2 + 24 : wide ? -14 : -64;
  const formTop = stacked ? 334 : 50;
  const formW = stacked ? card - 49 : 369;
  const field = (i: number, height: number): Box => ({ left: formLeft - 4, top: formTop - 4 + i * 72, width: formW + 8, height: height + 8 });
  return {
    profile: { left: -card / 2, top: 22, width: wide ? 280 : 240, height: 230 } as Box,
    days: { left: left - 4, top: top - 36, width: pitch * 7 + 4, height: pitch * 6 + 36 } as Box,
    next: { left: stacked ? card / 2 - 56 : wide ? -card / 2 + 704 : card / 2 - 297, top: stacked ? 245 : 13, width: 36, height: 36 } as Box,
    /** The day's own square, or null when that day is not on screen. */
    day(date: string, month: string, today: string): Box | null {
      if (frameW >= 768 && stacked) return null; // an in-between layout: point at the whole calendar instead
      const i = calGrid(month, today).indexOf(date);
      return i < 0 ? null : { left: left + (i % 7) * pitch, top: top + Math.floor(i / 7) * pitch, width: size, height: size };
    },
    time(index: number, month: string, today: string): Box {
      if (stacked) return { left: -card / 2 + 20, top: top + Math.ceil(calGrid(month, today).length / 7) * pitch + 58 + index * 46, width: card - 40, height: 46 };
      return { left: (wide ? -card / 2 + 781 : card / 2 - 220) - 4, top: 51 + index * 46, width: (wide ? 239 : 199) + 8, height: 46 };
    },
    name: field(0, 30),
    email: field(1, 30),
    notes: field(2, 70),
    confirm: { left: stacked ? card / 2 - 106 : wide ? 274 : 224, top: stacked ? 650 : 389, width: 86, height: 40 } as Box,
  };
}
