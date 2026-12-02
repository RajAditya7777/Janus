"use client";

/**
 * What the companion "sees": the text inside the viewport. It leaves out the companion's own UI
 * (marked `data-capture-skip`), so the model reads the page, not its own chat.
 */

const SKIP = "[data-capture-skip]";

export function readVisibleText(max = 3_000): string {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const seen = new Set<string>();
  const lines: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        return (node as Element).matches(`${SKIP}, script, style, noscript, svg`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let length = 0;
  for (let node = walker.nextNode(); node && length < max; node = walker.nextNode()) {
    const text = node.textContent?.replace(/\s+/g, " ").trim();
    const parent = node.parentElement;
    if (!text || !parent || seen.has(text)) continue;
    const r = parent.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw || r.width === 0) continue;
    seen.add(text);
    lines.push(text);
    length += text.length + 1;
  }
  return lines.join("\n").slice(0, max);
}
