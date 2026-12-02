"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { auditWorkflow, renderTemplate, type Card, type CompanionReply, type Step, type View, type Workflow } from "@/lib/companion/actions";
import { parseControlCommand, type ControlCommand } from "@/lib/companion/commands";
import { buildWorkflow, type WorkflowId } from "@/lib/companion/workflows";
import { ELEMENTS, PAGES, getElement, pageForPath, validate, type ElementId, type PageId } from "@/lib/companion/registry";
import { BrowserSpeechToText, BrowserTextToSpeech, isLikelyEcho, type SpeechToText, type TextToSpeech } from "@/lib/companion/voice";
import { createVoiceEngines } from "@/lib/companion/voice-server";
import { serverTranscribe } from "@/lib/companion/stt-server";
import { LocalSpeechToText, fixAccentMishearings, localWhisperSupported, onModelStatus, preloadWhisper, type ModelStatus } from "@/lib/companion/whisper-local";
import { setMicLevel } from "@/lib/companion/mic-level";
import { readVisibleText } from "@/lib/companion/look";
import { speechBegin, speechEnd, speechPart } from "@/lib/companion/speech-clock";
import { WakeListener, parseWake } from "@/lib/companion/wake";
import { petReact } from "@/lib/companion/page-reactions";
import { CAL_STEP_EVENT, closeBooking, openBooking, type CalStep } from "@/lib/site/booking";

/** Wait for the booking calendar to report a step (or a later one). Resolves false if it closes or the run is cancelled. */
function waitForCal(want: CalStep, alive: () => boolean, timeoutMs = 10 * 60_000): Promise<boolean> {
  const order: CalStep[] = ["ready", "date", "form", "booked"];
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.removeEventListener(CAL_STEP_EVENT, on);
      clearInterval(poll);
      clearTimeout(timer);
      resolve(ok);
    };
    const on = (e: Event) => {
      const step = (e as CustomEvent<{ step: CalStep }>).detail.step;
      if (step === "closed") return finish(false);
      if (order.indexOf(step) >= order.indexOf(want)) finish(true);
    };
    window.addEventListener(CAL_STEP_EVENT, on);
    const poll = setInterval(() => !alive() && finish(false), 300);
    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}

const MUTE_KEY = "janus.pet.muted";
/** Remembers that this browser has no working Web Speech service, so voice starts on local Whisper. */
const STT_KEY = "janus.pet.stt";
/** Hands-free "Okay Jano" is opt-in and remembered per visitor. */
const WAKE_KEY = "janus.pet.wake";

// ───────────────────────────── Types ─────────────────────────────

export type PetState = "idle" | "listening" | "thinking" | "speaking" | "moving" | "pointing" | "waiting" | "celebrating" | "error";

export interface ChatEntry {
  id: number;
  role: "user" | "assistant" | "system";
  text: string;
  cards?: Card[];
  suggestions?: string[];
  meta?: { engine?: string; tools?: CompanionReply["toolCalls"] };
}

type RunStatus = "running" | "waiting_input" | "waiting_action" | "error" | "done";

export interface RunState {
  workflow: Workflow;
  index: number;
  status: RunStatus;
  /** For request_input: a value the companion offers to fill, pending the user's yes. */
  offer?: string;
  error?: string;
}

interface FieldHandle {
  get(): string;
  set(value: string): void;
}

interface CompanionApi {
  page: PageId;
  petState: PetState;
  target: ElementId | null;
  bubble: string | null;
  /** Data cards that belong to the line in the bubble (live freight numbers, invoice audit). */
  bubbleCards: Card[];
  messages: ChatEntry[];
  run: RunState | null;
  view: View | null;
  closeView(): void;
  openView(v: View): void;
  panelOpen: boolean;
  setPanelOpen(open: boolean): void;
  engine: "llm" | "rules" | "unknown";
  voice: {
    sttSupported: boolean;
    listening: boolean;
    interim: string;
    handsFree: boolean;
    muted: boolean;
    micError: string | null;
    /** "browser" = the browser's speech service, "local" = Whisper in this tab, "server" = Whisper on a server (e.g. Colab GPU). */
    engine: "browser" | "local" | "server";
    model: ModelStatus;
    /** Hands-free wake word ("Okay Jano") is on. */
    wake: boolean;
  };
  setWake(on: boolean): void;
  toggleMic(): void;
  setMuted(m: boolean): void;
  /** Typed or spoken input: control commands are handled locally first, then the LLM. */
  input(text: string): void;
  uploadPdf(file: File): Promise<void>;
  /** Start a hand-authored journey directly, without a round trip to the model. */
  startJourney(id: WorkflowId): void;
  /** Speak a line as the pet (used by the money-flow story). Resolves when it is done talking. */
  say(text: string, opts?: { log?: boolean; state?: PetState }): Promise<void>;
  stopSpeaking(): void;
  /** Finish the current sentence, then go quiet (for when the visitor acts mid-explanation). */
  wrapUpSpeaking(): void;
  setPetState(s: PetState): void;
  guide: {
    highlight(target: ElementId, say?: string): Promise<void>;
    explain(target?: ElementId): Promise<void>;
    fill(target: ElementId, value: string): void;
    confirmOffer(): void;
    completeStep(): void;
    back(): void;
    repeat(): void;
    restart(): void;
    cancel(): void;
    retry(): void;
  };
  registerField(id: ElementId, handle: FieldHandle): () => void;
  notifyFieldChange(id: ElementId): void;
  setPageContext(ctx: Record<string, unknown>): void;
}

const Ctx = createContext<CompanionApi | null>(null);
export const useCompanion = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCompanion outside CompanionProvider");
  return v;
};

// ───────────────────────────── Helpers ─────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const el = (id: string) => document.querySelector<HTMLElement>(`[data-companion="${id}"]`);

function waitForElement(id: string, timeoutMs = 4_000): Promise<HTMLElement | null> {
  const found = el(id);
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    const obs = new MutationObserver(() => {
      const hit = el(id);
      if (hit) {
        obs.disconnect();
        clearTimeout(timer);
        resolve(hit);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-companion"] });
    const timer = setTimeout(() => {
      obs.disconnect();
      resolve(null);
    }, timeoutMs);
  });
}

// ───────────────────────────── Provider ─────────────────────────────

export function CompanionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const page = pageForPath(pathname);

  const [petState, setPetState] = useState<PetState>("idle");
  const [target, setTarget] = useState<ElementId | null>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const [bubbleCards, setBubbleCards] = useState<Card[]>([]);
  /** The last thing the visitor said came from the microphone: keep the conversation in voice. */
  const voiceTurnRef = useRef(false);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [run, setRun] = useState<RunState | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [engine, setEngine] = useState<"llm" | "rules" | "unknown">("unknown");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [handsFree, setHandsFree] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [sttSupported, setSttSupported] = useState(false);
  const [sttEngine, setSttEngine] = useState<"browser" | "local" | "server">("browser");
  const sttEngineRef = useRef(sttEngine);
  sttEngineRef.current = sttEngine;
  /** Server speech recognition stopped answering (e.g. the Colab session ended): use the in-browser model. */
  const fallbackToLocalRef = useRef<() => void>(() => {});
  const [model, setModel] = useState<ModelStatus>({ state: "idle", progress: 0 });
  const [wake, setWakeState] = useState(false);
  const wakeRef = useRef<WakeListener | null>(null);
  const handleWakeRef = useRef<(rest: string) => void>(() => {});
  /** After "Okay Jano", the wake listener's next phrase is the question (until this time). */
  const wakeQuestionUntil = useRef(0);
  const [wakeQuestion, setWakeQuestion] = useState(false);

  const runRef = useRef<RunState | null>(null);
  const pageRef = useRef(page);
  const viewRef = useRef<View | null>(null);
  const tokenRef = useRef(0);
  const lastSpokenRef = useRef<string | null>(null);
  const speakingTextRef = useRef<string | null>(null);
  const fields = useRef(new Map<ElementId, FieldHandle>());
  const fieldTimers = useRef(new Map<ElementId, ReturnType<typeof setTimeout>>());
  const tts = useRef<(TextToSpeech & { muted: boolean }) | null>(null);
  const stt = useRef<(SpeechToText & { onLevel?: (level: number) => void }) | null>(null);
  const msgId = useRef(0);
  const handleUtteranceRef = useRef<(t: string) => void>(() => {});

  pageRef.current = page;
  viewRef.current = view;
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const commitRun = (r: RunState | null) => {
    runRef.current = r;
    setRun(r);
  };

  const addMessage = useCallback((role: ChatEntry["role"], text: string, extra: Omit<ChatEntry, "id" | "role" | "text"> = {}) => {
    setMessages((m) => [...m.slice(-40), { id: ++msgId.current, role, text, ...extra }]);
  }, []);

  // ── Speech out ──
  const speak = useCallback(
    async (text: string, opts: { log?: boolean; state?: PetState } = {}) => {
      lastSpokenRef.current = text;
      speakingTextRef.current = text;
      setBubble(text);
      if (opts.log !== false) addMessage("assistant", text);
      setPetState("speaking");
      speechBegin(text);
      await tts.current?.speak(text, { onPart: (from, to, ms) => speechPart(text, from, to, ms) });
      speechEnd(text);
      if (speakingTextRef.current === text) speakingTextRef.current = null;
      setPetState((s) => (s === "speaking" ? (opts.state ?? "idle") : s));
    },
    [addMessage],
  );

  const stopSpeaking = useCallback(() => {
    if (speakingTextRef.current) speechEnd(speakingTextRef.current);
    tts.current?.cancel();
    speakingTextRef.current = null;
  }, []);

  // ── Guide primitives ──
  const navigate = useCallback(
    async (to: PageId) => {
      if ((pageRef.current as string) !== to) {
        setPetState("moving");
        router.push(PAGES[to as PageId].path);
        const start = Date.now();
        while ((pageRef.current as string) !== to && Date.now() - start < 5_000) await sleep(50);
        await sleep(250);
      }
    },
    [router],
  );

  /** Move the pet to an element, scrolling it into the free band first. */
  const focus = useCallback(
    async (id: ElementId): Promise<boolean> => {
      const spec: { page: string } = ELEMENTS[id];
      if (spec.page !== "global" && spec.page !== pageRef.current) await navigate(spec.page as PageId);
      const node = await waitForElement(id);
      if (!node) return false;
      const inDialog = !!node.closest("[role=dialog]");
      const r = node.getBoundingClientRect();
      const topReserve = 110;
      const bottomReserve = runRef.current ? 150 : 80;
      if (!inDialog && (r.top < topReserve || r.bottom > window.innerHeight - bottomReserve)) {
        const bandCentre = topReserve + (window.innerHeight - topReserve - bottomReserve) / 2;
        window.scrollBy({ top: r.top + Math.min(r.height, 320) / 2 - bandCentre, behavior: "smooth" });
        await sleep(650);
      }
      setPetState("moving");
      setTarget(id);
      await sleep(650);
      setPetState("pointing");
      return true;
    },
    [navigate],
  );

  const goHome = useCallback(() => {
    setTarget(null);
    setBubble(null);
    setBubbleCards([]);
    setPetState("idle");
  }, []);

  // ── Workflow runner ──
  const fieldValues = () => Object.fromEntries([...fields.current].map(([k, h]) => [k, h.get()]));

  const finish = useCallback(
    async (celebrateText?: string) => {
      const r = runRef.current;
      if (!r) return;
      commitRun({ ...r, status: "done" });
      if (celebrateText) {
        setTarget(null);
        setPetState("celebrating");
        await speak(celebrateText, { state: "celebrating" });
        await sleep(700);
      }
      commitRun(null);
      if (!viewRef.current) goHome();
    },
    [goHome, speak],
  );

  /** Executes one step. Returns how the runner should proceed. */
  const executeStep = async (step: Step, i: number, alive: () => boolean): Promise<"next" | "pause" | "error" | "end"> => {
    const fail = async (message: string) => {
      setPetState("error");
      const r = runRef.current;
      if (r) commitRun({ ...r, index: i, status: "error", error: message });
      await speak(message, { state: "error" });
      return "error" as const;
    };

    switch (step.type) {
      case "navigate_to_page": {
        setTarget(null);
        await navigate(step.page as PageId);
        if (step.say && alive()) await speak(step.say);
        return "next";
      }
      case "show": {
        // The only thing the pet opens is the site's own booking calendar, like the demo buttons do.
        setTarget(null);
        setPanelOpen(false);
        const ready = waitForCal("ready", alive, 12_000);
        openBooking("modal");
        if (step.say && alive()) await speak(step.say, { state: "idle" });
        await ready;
        await sleep(300);
        return "next";
      }
      case "wait_for_event": {
        if (step.target) await focus(step.target);
        const want: CalStep = step.event === "cal_date" ? "date" : step.event === "cal_form" ? "form" : "booked";
        const r = runRef.current!;
        commitRun({ ...r, index: i, status: "waiting_action" });
        const happened = waitForCal(want, alive);
        await speak(step.say, { state: "waiting" });
        setPetState("waiting");
        if (!(await happened)) {
          if (alive()) cancel();
          return "end";
        }
        if (!alive()) return "end";
        setPetState("celebrating");
        setBubble("Nice!");
        await sleep(700);
        return "next";
      }
      case "point": {
        // Pointing at a FAQ question also opens its answer, so the visitor can read it.
        const faq = /^faq-(\d)$/.exec(step.target);
        if (faq) window.dispatchEvent(new CustomEvent("janus:faq", { detail: { index: Number(faq[1]) - 1 } }));
        if (!(await focus(step.target))) return fail(`I can't find "${ELEMENTS[step.target].label}" right now. Say next to skip it, or stop.`);
        if (!alive()) return "next";
        await speak(step.say, { state: "pointing" });
        await sleep(400);
        return "next";
      }
      case "request_input": {
        if (!(await focus(step.target))) return fail(`I can't find the ${ELEMENTS[step.target].label} field. Say next to skip it.`);
        // Put the cursor in the box so the visitor can type straight away (focus only, never a click).
        el(step.target)?.querySelector<HTMLInputElement | HTMLSelectElement>("input, select, textarea")?.focus({ preventScroll: true });
        const r = runRef.current!;
        commitRun({ ...r, index: i, status: "waiting_input", offer: step.suggestedValue });
        await speak(step.say, { state: "waiting" });
        if (!alive()) return "pause";
        // Talking with the pup? Open the mic again so the visitor can just say the answer.
        if (voiceTurnRef.current && stt.current?.supported) {
          void stt.current.start();
          setPetState("listening");
        }
        const spec = getElement(step.target)!;
        const value = fields.current.get(step.target)?.get() ?? "";
        // Already filled with something valid (and not just our own suggestion pending a yes): move on.
        if (spec.validation && value && !validate(spec.validation, value) && (!step.suggestedValue || value === step.suggestedValue)) return "next";
        setPetState("waiting");
        return "pause";
      }
      case "call_tool": {
        if (step.target) await focus(step.target);
        setPetState("thinking");
        const args = Object.fromEntries(Object.entries(step.args).map(([k, v]) => [k, renderTemplate(v, { fields: fieldValues() })]));
        let data: Record<string, unknown> & { card?: Card };
        try {
          const res = await fetch("/api/freight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool: step.tool, args }) });
          data = await res.json();
          if (!res.ok || data?.ok === false) throw new Error(`HTTP ${res.status}`);
        } catch {
          return fail("The freight data didn't answer just now. Say repeat to try again, or next to skip.");
        }
        if (!alive()) return "next";
        const line = renderTemplate(step.say, { result: data, fields: fieldValues() });
        setBubbleCards(data.card ? [data.card] : []);
        addMessage("assistant", line, { cards: data.card ? [data.card] : undefined, meta: { tools: [{ tool: step.tool, ok: true, provenance: String(data.provenance ?? ""), ms: Number(data.ms ?? 0) }] } });
        await speak(line, { state: step.target ? "pointing" : "idle", log: false });
        await sleep(400);
        return "next";
      }
      case "wait_for_user_action": {
        if (!(await focus(step.target))) return fail(`I can't find the ${ELEMENTS[step.target].label} button.`);
        const r = runRef.current!;
        commitRun({ ...r, index: i, status: "waiting_action" });
        await speak(step.say, { state: "waiting" });
        setPetState("waiting");
        return "pause";
      }
      case "stop_before_signing": {
        if (!(await focus(step.target))) return fail("The form isn't open any more. Say book a demo to start again.");
        await speak(step.say, { state: "pointing" });
        // Keep pointing at the button until the visitor presses it or closes the form.
        const r = runRef.current!;
        commitRun({ ...r, index: i, status: "done" });
        return "end";
      }
      case "celebrate": {
        await finish(step.say);
        return "end";
      }
    }
  };

  const runFrom = useCallback(
    async (index: number) => {
      const token = ++tokenRef.current;
      const alive = () => token === tokenRef.current;
      const current = runRef.current;
      if (!current) return;
      for (let i = index; i < current.workflow.steps.length; i++) {
        if (!alive()) return;
        const step = current.workflow.steps[i]!;
        commitRun({ ...current, index: i, status: "running", offer: undefined, error: undefined });
        const outcome = await executeStep(step, i, alive);
        if (!alive()) return;
        if (outcome !== "next") return;
      }
      if (alive() && runRef.current?.status === "running") {
        const last = current.workflow.steps[current.workflow.steps.length - 1];
        await finish(last?.type === "show" ? undefined : "That's the tour! Ask me anything, or say book a demo.");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finish],
  );

  const cancel = useCallback(() => {
    tokenRef.current++;
    tts.current?.cancel();
    speakingTextRef.current = null;
    commitRun(null);
    goHome();
  }, [goHome]);

  const startWorkflow = useCallback(
    (wf: Workflow) => {
      const problems = auditWorkflow(wf);
      if (problems.length) {
        console.warn("[companion] refused workflow", problems);
        addMessage("system", "I refused an unsafe or invalid plan.");
        return;
      }
      stopSpeaking();
      commitRun({ workflow: wf, index: 0, status: "running" });
      void runFrom(0);
    },
    [addMessage, runFrom, stopSpeaking],
  );

  // ── Guide API ──
  const completeStep = useCallback(() => {
    const r = runRef.current;
    if (!r) return;
    if (r.status === "done") return cancel();
    stopSpeaking();
    void runFrom(r.index + 1);
  }, [cancel, runFrom, stopSpeaking]);

  const back = useCallback(() => {
    const r = runRef.current;
    if (!r) return;
    stopSpeaking();
    let i = Math.max(0, r.index - 1);
    while (i > 0 && r.workflow.steps[i]!.type === "show") i--;
    void runFrom(i);
  }, [runFrom, stopSpeaking]);

  const repeat = useCallback(() => {
    const r = runRef.current;
    stopSpeaking();
    if (r && r.status === "error") return void runFrom(r.index);
    if (lastSpokenRef.current) void speak(lastSpokenRef.current, { log: false, state: r ? "pointing" : "idle" });
  }, [runFrom, speak, stopSpeaking]);

  const restart = useCallback(() => {
    if (runRef.current) {
      stopSpeaking();
      void runFrom(0);
    }
  }, [runFrom, stopSpeaking]);

  const fill = useCallback((id: ElementId, value: string) => {
    const spec = getElement(id);
    // Hard safety rule, enforced here regardless of who asked: only fillable, non-sensitive inputs.
    if (!spec?.fillable || spec.sensitive) return;
    fields.current.get(id)?.set(value);
  }, []);

  const confirmOffer = useCallback(() => {
    const r = runRef.current;
    if (!r || r.status !== "waiting_input" || !r.offer) return;
    const step = r.workflow.steps[r.index];
    if (step?.type !== "request_input") return;
    fill(step.target, r.offer);
  }, [fill]);

  const explain = useCallback(
    async (id?: ElementId) => {
      const r = runRef.current;
      const step = r?.workflow.steps[r.index];
      const t = id ?? (step && "target" in step ? step.target : undefined) ?? target ?? undefined;
      if (!t) return speak(`This is Janus. ${PAGES[pageRef.current].summary}`);
      if (!r && !(await focus(t))) return;
      await speak(ELEMENTS[t].description, { state: r ? "pointing" : "idle" });
    },
    [focus, speak, target],
  );

  const highlight = useCallback(
    async (id: ElementId, say?: string) => {
      if (!(await focus(id))) {
        setPetState("error");
        return void speak(`I couldn't find ${ELEMENTS[id].label} here.`, { state: "error" });
      }
      await speak(say ?? ELEMENTS[id].description, { state: "pointing", log: false });
    },
    [focus, speak],
  );

  const retry = useCallback(() => {
    const r = runRef.current;
    if (r) void runFrom(r.index);
  }, [runFrom]);

  // ── Fields ──
  const registerField = useCallback((id: ElementId, handle: FieldHandle) => {
    fields.current.set(id, handle);
    return () => {
      if (fields.current.get(id) === handle) fields.current.delete(id);
    };
  }, []);

  /** Typing pauses ~0.8s → if the waiting field is now valid, advance. */
  const notifyFieldChange = useCallback(
    (id: ElementId) => {
      const r = runRef.current;
      if (!r || r.status !== "waiting_input") return;
      const step = r.workflow.steps[r.index];
      if (step?.type !== "request_input" || step.target !== id) return;
      clearTimeout(fieldTimers.current.get(id));
      fieldTimers.current.set(
        id,
        setTimeout(() => {
          const rule = getElement(id)?.validation;
          const value = fields.current.get(id)?.get() ?? "";
          const problem = rule ? validate(rule, value) : null;
          if (!problem) {
            stopSpeaking();
            setBubble("Got it!");
            setPetState("celebrating");
            setTimeout(() => runRef.current === r && completeStep(), 450);
          } else if (value) {
            setBubble(problem);
            setPetState("error");
          }
        }, 800),
      );
    },
    [completeStep, stopSpeaking],
  );

  // Wait-for-user-action: observe clicks on the target. The companion never dispatches clicks itself.
  useEffect(() => {
    if (run?.status !== "waiting_action") return;
    const step = run.workflow.steps[run.index];
    if (step?.type !== "wait_for_user_action") return;
    const onClick = (e: MouseEvent) => {
      const hit = (e.target as HTMLElement | null)?.closest(`[data-companion="${step.target}"]`);
      if (hit && e.isTrusted) setTimeout(completeStep, 200);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [run, completeStep]);

  // ── Conversation ──
  const historyRef = useRef<{ role: "user" | "assistant"; content: string }[]>([]);
  const pageContextRef = useRef<Record<string, unknown>>({});
  const setPageContext = useCallback((ctx: Record<string, unknown>) => {
    pageContextRef.current = { ...pageContextRef.current, ...ctx };
  }, []);

  const handleReply = useCallback(
    async (reply: CompanionReply, utterance: string | null) => {
      setEngine(reply.engine);
      if (utterance) historyRef.current.push({ role: "user", content: utterance }, { role: "assistant", content: reply.speech });
      addMessage("assistant", reply.speech, { cards: reply.cards, suggestions: reply.suggestions, meta: { engine: reply.engine, tools: reply.toolCalls } });
      setBubbleCards(reply.workflow || reply.view ? [] : reply.cards);
      if (reply.workflow) {
        if (runRef.current) cancel();
        // The popup steps aside so the pet can point at the page.
        setPanelOpen(false);
        await speak(reply.speech, { log: false });
        startWorkflow(reply.workflow);
      } else if (reply.view) {
        setPanelOpen(false);
        setView(reply.view);
        await speak(reply.speech, { log: false });
      } else if (reply.point && !panelOpenRef.current) {
        // With the chat open the answer is already on screen; pointing would cover it.
        await highlight(reply.point.target as ElementId, reply.point.say ?? reply.speech);
      } else {
        await speak(reply.speech, { log: false, state: reply.needsClarification ? "waiting" : "idle" });
      }
    },
    [addMessage, cancel, highlight, speak, startWorkflow],
  );

  const send = useCallback(
    async (text: string) => {
      const utterance = text.trim();
      if (!utterance) return;
      stopSpeaking();
      setPetState("thinking");
      setBubble(null);
      setBubbleCards([]);
      try {
        const res = await fetch("/api/companion", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            utterance,
            page: pageRef.current,
            history: historyRef.current.slice(-8),
            fields: fieldValues(),
            pageContext: pageContextRef.current,
            pageText: readVisibleText(),
          }),
        });
        if (res.status === 429) throw new Error("rate");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await handleReply((await res.json()) as CompanionReply, utterance);
      } catch (e) {
        setPetState("error");
        await speak((e as Error).message === "rate" ? "Phew, that's a lot of questions! Give me a few seconds." : "Sorry, I lost my connection for a moment. Could you try again?", { state: "error" });
      }
    },
     
    [handleReply, speak, stopSpeaking],
  );

  const uploadPdf = useCallback(
    async (file: File) => {
      addMessage("user", `📎 ${file.name}`);
      stopSpeaking();
      setPetState("thinking");
      setBubble("Reading your invoice…");
      try {
        const form = new FormData();
        form.set("file", file);
        const res = await fetch("/api/pdf", { method: "POST", body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error ?? "failed");
        await handleReply(data as CompanionReply, `I uploaded the invoice ${file.name}`);
      } catch (e) {
        setPetState("error");
        await speak(`I couldn't read that file: ${(e as Error).message}.`, { state: "error" });
      }
    },
    [addMessage, handleReply, speak, stopSpeaking],
  );

  const setMuted = useCallback((m: boolean) => {
    setMutedState(m);
    try {
      localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    } catch {
      /* per-visitor convenience only */
    }
    if (tts.current) {
      tts.current.muted = m;
      if (m) tts.current.cancel();
    }
  }, []);

  const handleControl = useCallback(
    (cmd: ControlCommand): boolean => {
      const r = runRef.current;
      switch (cmd.kind) {
        case "stop":
          if (r) cancel();
          else {
            stopSpeaking();
            goHome();
          }
          return true;
        case "mute":
          setMuted(true);
          addMessage("assistant", 'Voice off. I\'ll show everything as text. Say "voice on" to hear me again.');
          return true;
        case "unmute":
          setMuted(false);
          void speak("Voice is back on.");
          return true;
        case "repeat":
          repeat();
          return true;
        case "next":
          if (!r) return false;
          completeStep();
          return true;
        case "back":
          if (!r) return false;
          back();
          return true;
        case "restart":
          if (!r) return false;
          restart();
          return true;
        case "explain":
          void explain();
          return true;
        case "confirm":
          if (r?.status === "waiting_input" && r.offer) {
            confirmOffer();
            return true;
          }
          if (r?.status === "error") {
            retry();
            return true;
          }
          return false;
        case "decline":
          if (r?.status === "waiting_input") {
            commitRun({ ...r, offer: undefined });
            void speak("No problem. Type it in and I'll continue when it looks right.", { state: "waiting" });
            return true;
          }
          return false;
        case "provide_value":
          return false;
      }
    },
    [addMessage, back, cancel, completeStep, confirmOffer, explain, goHome, repeat, restart, retry, setMuted, speak, stopSpeaking],
  );

  /** While a form field is waiting, a short spoken answer ("Priya Shah", "acme@x.com") is offered as its value. */
  const offerSpokenValue = useCallback(
    (text: string): boolean => {
      const r = runRef.current;
      if (r?.status !== "waiting_input") return false;
      const step = r.workflow.steps[r.index];
      if (step?.type !== "request_input") return false;
      const spec = getElement(step.target)!;
      let value = text.trim().replace(/[.!?]+$/, "");
      if (spec.validation === "email") value = value.replace(/\s+at\s+/i, "@").replace(/\s+dot\s+/gi, ".").replace(/\s+/g, "").toLowerCase();
      if (spec.validation === "person-name" || spec.validation === "company") value = value.replace(/^(my name is|i am|i'm|it's|it is|we are|company is)\s+/i, "");
      if (spec.validation && validate(spec.validation, value)) return false;
      fill(step.target, value);
      return true;
    },
    [fill],
  );

  const handleUtterance = useCallback(
    (raw: string, source: "voice" | "typed" = "voice") => {
      // "Okay Jano, …" said into the open mic: the name is a greeting, not part of the question.
      const named = parseWake(raw);
      const text = (named.woke ? named.rest : raw).trim();
      if (named.woke && !text) return void petReact("hi", "Yes?");
      if (!text) return;
      const speaking = speakingTextRef.current;
      const cmd = parseControlCommand(text);
      if (speaking) {
        if (cmd?.kind === "stop" || cmd?.kind === "mute") return void handleControl(cmd);
        if (source === "voice" && isLikelyEcho(text, speaking)) return;
        stopSpeaking();
      }
      addMessage("user", text);
      if (cmd && handleControl(cmd)) return;
      if (offerSpokenValue(text)) return;
      void send(text);
    },
    [addMessage, handleControl, offerSpokenValue, send, stopSpeaking],
  );
  handleUtteranceRef.current = handleUtterance;

  // ── Voice wiring ──
  useEffect(() => {
    let disposed = false;
    tts.current = new BrowserTextToSpeech();
    try {
      if (localStorage.getItem(MUTE_KEY) === "1") {
        tts.current.muted = true;
        setMutedState(true);
      }
    } catch {
      /* storage blocked: default to voice on */
    }
    const wire = (rec: SpeechToText & { onLevel?: (level: number) => void }) => {
      rec.onLevel = setMicLevel;
      rec.onStateChange = (on) => {
        if (!on) {
          setMicLevel(0);
          setHandsFree(false);
        }
        setListening(on);
        if (on) setMicError(null);
      };
      rec.onInterim = (t) => {
        setInterim(t);
        if (rec instanceof BrowserSpeechToText) setMicLevel(0.35 + Math.random() * 0.4);
        if (t === "Transcribing…") {
          // The visitor finished talking: the panel steps aside and the pup thinks out on the page.
          setPanelOpen(false);
          setPetState("thinking");
        } else if (!speakingTextRef.current) setPetState((s) => (s === "idle" || s === "waiting" ? "listening" : s));
      };
      rec.onFinal = (t) => {
        setInterim("");
        setMicLevel(0);
        setPanelOpen(false);
        voiceTurnRef.current = true;
        handleUtteranceRef.current(fixAccentMishearings(t));
      };
      rec.onError = (kind) => {
        // The server Whisper (e.g. on Colab) is unreachable: carry on with the in-browser model.
        if (kind === "other" && sttEngineRef.current === "server") {
          fallbackToLocalRef.current();
          setMicError("The cloud voice model is offline, so I'm using the in-browser one. Please say that again.");
          return;
        }
        // This browser can't reach a speech service (embedded browsers, Brave, Arc…): switch to
        // Whisper running locally in the tab, and keep listening without bothering the visitor.
        if ((kind === "network" || kind === "unsupported") && rec instanceof BrowserSpeechToText && localWhisperSupported()) {
          rec.stop();
          try {
            localStorage.setItem(STT_KEY, "local");
          } catch {
            /* per-visitor convenience only */
          }
          const local = switchToLocal();
          setMicError(null);
          setHandsFree(true);
          void local.start();
          return;
        }
        const msg =
          kind === "not-allowed"
            ? "Microphone access is blocked. Allow it in the address bar, or tap a button below."
            : kind === "network"
              ? "Speech recognition needs a network connection. Tap a button below instead."
              : kind === "unsupported"
                ? "Voice needs Chrome or Edge. Tap a button below instead."
                : "I didn't catch that. Tap the mic and try again?";
        if (kind === "no-speech") setPetState((s) => (s === "thinking" ? "idle" : s));
        setMicError(msg);
        if (kind === "not-allowed" || kind === "unsupported") setHandsFree(false);
      };
      stt.current = rec;
      setSttSupported(rec.supported);
    };
    const switchToLocal = () => {
      const local = new LocalSpeechToText();
      wire(local);
      setSttEngine("local");
      return local;
    };
    fallbackToLocalRef.current = () => {
      if (sttEngineRef.current !== "server" || !localWhisperSupported()) return;
      stt.current?.stop();
      switchToLocal();
    };
    const offModel = onModelStatus(setModel);
    let rememberedLocal = false;
    try {
      rememberedLocal = localStorage.getItem(STT_KEY) === "local";
    } catch {
      /* ignore */
    }
    // One question per tap: the mic closes as soon as the visitor stops talking.
    const browserRec = new BrowserSpeechToText({ continuous: false });
    if ((rememberedLocal || !browserRec.supported) && localWhisperSupported()) switchToLocal();
    else wire(browserRec);
    void createVoiceEngines().then((v) => {
      if (disposed) return;
      if (v.kind.tts === "server" && !speakingTextRef.current) {
        v.tts.muted = tts.current?.muted ?? false;
        tts.current = v.tts;
      }
      if (v.kind.stt === "server") {
        // A server Whisper is configured (e.g. on a Colab GPU): best accuracy, no model in the browser.
        stt.current?.stop();
        wire(new LocalSpeechToText({ transcribe: serverTranscribe }));
        setSttEngine("server");
      }
    });
    fetch("/api/companion")
      .then((r) => r.json())
      .then((d) => setEngine(d.engine))
      .catch(() => {});
    return () => {
      disposed = true;
      offModel();
      stt.current?.stop();
      tts.current?.cancel();
    };
  }, []);

  const toggleMic = useCallback(() => {
    if (!stt.current?.supported) {
      setMicError("Voice needs Chrome or Edge. Tap a button below instead.");
      setPanelOpen(true);
      return;
    }
    // Hands-free is on: its microphone is already open, so a tap just means "I'm asking now".
    if (wake && wakeRef.current) {
      if (wakeQuestionUntil.current) {
        wakeQuestionUntil.current = 0;
        setWakeQuestion(false);
        setPetState((s) => (s === "listening" ? "idle" : s));
      } else handleWakeRef.current("");
      return;
    }
    if (listening || handsFree || interim === "Transcribing…") {
      setHandsFree(false);
      stt.current.stop();
      setInterim("");
      setPetState((s) => (s === "listening" || s === "thinking" ? "idle" : s));
    } else {
      stopSpeaking();
      setHandsFree(true);
      stt.current.start();
      setPetState("listening");
    }
  }, [handsFree, interim, listening, stopSpeaking, wake]);

  // ── Hands-free wake word ──
  useEffect(() => {
    try {
      if (localStorage.getItem(WAKE_KEY) === "1") setWakeState(true);
    } catch {
      /* storage blocked: stays off */
    }
  }, []);

  const setWake = useCallback((on: boolean) => {
    setWakeState(on);
    try {
      localStorage.setItem(WAKE_KEY, on ? "1" : "0");
    } catch {
      /* per-visitor convenience only */
    }
  }, []);

  // One background listener per speech engine, created only while the wake word is switched on.
  useEffect(() => {
    if (!wake) return;
    const l = new WakeListener(sttEngine);
    if (!l.supported) {
      setMicError("Hands-free needs microphone support in this browser.");
      setWake(false);
      return;
    }
    l.onHeard = (raw) => {
      const text = fixAccentMishearings(raw);
      const named = parseWake(text);
      if (named.woke) return handleWakeRef.current(named.rest);
      if (Date.now() < wakeQuestionUntil.current) {
        // The question after "Okay Jano".
        wakeQuestionUntil.current = 0;
        setWakeQuestion(false);
        voiceTurnRef.current = true;
        setPanelOpen(false);
        handleUtteranceRef.current(text);
      }
    };
    l.onInterim = (t) => {
      if (t === "Transcribing…" && Date.now() < wakeQuestionUntil.current) setPetState("thinking");
    };
    l.onLevel = (level) => {
      if (Date.now() < wakeQuestionUntil.current) setMicLevel(level);
    };
    l.onError = (kind) => {
      if (kind === "other" && sttEngine === "server") return fallbackToLocalRef.current();
      if (kind === "not-allowed") {
        setMicError("Microphone access is blocked, so I can't listen for “Okay Jano”. Allow it in the address bar.");
        setWake(false);
      }
    };
    wakeRef.current = l;
    return () => {
      l.stop();
      if (wakeRef.current === l) wakeRef.current = null;
    };
  }, [wake, sttEngine, setWake]);

  // The wake listener steps aside while the question mic is open, so they never fight over the mic.
  const questionOpen = listening || handsFree || interim === "Transcribing…";
  useEffect(() => {
    const l = wakeRef.current;
    if (!l) return;
    if (wake && !questionOpen) {
      const t = setTimeout(() => l.start(), 350);
      return () => clearTimeout(t);
    }
    l.stop();
  }, [wake, questionOpen, sttEngine]);

  handleWakeRef.current = (rest: string) => {
    // Wake up (even from a nap), perk up and say hello.
    petReact("hi", "Yes? I'm listening");
    const words = rest.split(/\s+/).filter(Boolean).length;
    if (words >= 2) {
      // "Okay Jano, what does Janus do?" in one breath: answer it straight away.
      voiceTurnRef.current = true;
      setPanelOpen(false);
      handleUtteranceRef.current(rest);
      return;
    }
    // Just the name: the same open mic now listens for the question (for up to 10 seconds).
    stopSpeaking();
    wakeQuestionUntil.current = Date.now() + 10_000;
    setWakeQuestion(true);
    setPetState("listening");
    setTimeout(() => {
      if (wakeQuestionUntil.current && Date.now() >= wakeQuestionUntil.current) {
        wakeQuestionUntil.current = 0;
        setWakeQuestion(false);
        setMicLevel(0);
        setPetState((s) => (s === "listening" ? "idle" : s));
      }
    }, 10_200);
  };

  // On-device voice: start the one-time model download as soon as the visitor opens the panel or
  // hovers the pup, so it is usually ready by the time they finish their first sentence.
  useEffect(() => {
    if (sttEngine === "local" && panelOpen) preloadWhisper();
  }, [panelOpen, sttEngine]);

  // Escape always stops guidance (keyboard parity with "stop").
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (runRef.current || speakingTextRef.current)) handleControl({ kind: "stop" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleControl]);

  const closeView = useCallback(() => {
    setView(null);
    viewRef.current = null;
    closeBooking();
  }, []);

  const openView = useCallback((v: View) => {
    setPanelOpen(false);
    if (v === "booking") openBooking("modal");
  }, []);

  const api = useMemo<CompanionApi>(
    () => ({
      page,
      petState,
      target,
      bubble,
      bubbleCards,
      messages,
      run,
      view,
      closeView,
      openView,
      panelOpen,
      setPanelOpen,
      engine,
      voice: { sttSupported, listening: listening || wakeQuestion, interim, handsFree, muted, micError, engine: sttEngine, model, wake },
      setWake,
      toggleMic,
      setMuted,
      input: (text: string) => {
        voiceTurnRef.current = false;
        setPanelOpen(false);
        handleUtterance(text, "typed");
      },
      uploadPdf,
      startJourney: (id: WorkflowId) => startWorkflow(buildWorkflow(id)),
      say: speak,
      stopSpeaking,
      wrapUpSpeaking: () => tts.current?.wrapUp?.(),
      setPetState,
      guide: { highlight, explain, fill, confirmOffer, completeStep, back, repeat, restart, cancel, retry },
      registerField,
      notifyFieldChange,
      setPageContext,
    }),
    [page, petState, target, bubble, bubbleCards, messages, run, view, closeView, openView, panelOpen, engine, sttSupported, listening, interim, handsFree, muted, micError, sttEngine, model, wake, wakeQuestion, setWake, toggleMic, setMuted, handleUtterance, uploadPdf, startWorkflow, speak, stopSpeaking, highlight, explain, fill, confirmOffer, completeStep, back, repeat, restart, cancel, retry, registerField, notifyFieldChange, setPageContext],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/**
 * Forms call this to let the guide read, validate and (with confirmation) fill a field.
 * Returns an onChange wrapper that also notifies the guide.
 */
export function useGuidedField(id: ElementId, value: string, setValue: (v: string) => void) {
  const { registerField, notifyFieldChange } = useCompanion();
  const valueRef = useRef(value);
  valueRef.current = value;
  const setRef = useRef(setValue);
  setRef.current = setValue;

  useEffect(
    () =>
      registerField(id, {
        get: () => valueRef.current,
        set: (v) => {
          setRef.current(v);
          valueRef.current = v;
          notifyFieldChange(id);
        },
      }),
    [id, registerField, notifyFieldChange],
  );

  return useCallback(
    (v: string) => {
      setRef.current(v);
      valueRef.current = v;
      notifyFieldChange(id);
    },
    [id, notifyFieldChange],
  );
}
