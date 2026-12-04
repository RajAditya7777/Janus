"use client";

/**
 * Cal.com's official embed loader (the same embed.js janus.solutions uses). The embedded booking
 * page stays hidden until the parent page completes Cal's handshake, so a plain iframe is not enough.
 */

type CalFn = ((...args: unknown[]) => void) & { loaded?: boolean; ns?: Record<string, CalFn>; q?: unknown[] };

declare global {
  interface Window {
    Cal?: CalFn;
  }
}

const EMBED_SRC = "https://app.cal.com/embed/embed.js";

function ensureCal(): CalFn {
  const w = window;
  if (!w.Cal) {
    // Cal.com's published bootstrap snippet, unminified.
    const push = (api: CalFn, args: unknown) => api.q!.push(args);
    const cal = function (...args: unknown[]) {
      const self = w.Cal!;
      if (!self.loaded) {
        self.ns = {};
        self.q = self.q || [];
        const s = document.createElement("script");
        s.src = EMBED_SRC;
        s.async = true;
        document.head.appendChild(s);
        self.loaded = true;
      }
      if (args[0] === "init") {
        const api = function (...a: unknown[]) {
          push(api as CalFn, a);
        } as CalFn;
        api.q = api.q || [];
        const namespace = args[1];
        if (typeof namespace === "string") {
          self.ns![namespace] = self.ns![namespace] || api;
          push(self.ns![namespace]!, args);
          push(self, ["initNamespace", namespace]);
        } else push(self, args);
        return;
      }
      push(self, args);
    } as CalFn;
    cal.q = [];
    w.Cal = cal;
  }
  return w.Cal;
}

const inited = new Set<string>();

/** Render the booking calendar for `link` inline inside `el`, in its own namespace. */
export function calInline(el: HTMLElement, link: string, namespace: string, prefill: Record<string, string> = {}) {
  const Cal = ensureCal();
  if (!inited.has(namespace)) {
    Cal("init", namespace, { origin: "https://app.cal.com" });
    inited.add(namespace);
  }
  const api = () => Cal.ns?.[namespace];
  const run = () => {
    const ns = api();
    if (!ns) return void setTimeout(run, 30);
    ns("inline", { elementOrSelector: el, calLink: link, layout: "month_view", config: { layout: "month_view", theme: "auto", ...prefill } });
    ns("ui", { hideEventTypeDetails: false, layout: "month_view" });
  };
  run();
}
