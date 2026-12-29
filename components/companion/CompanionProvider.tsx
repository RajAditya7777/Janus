"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { auditWorkflow, renderTemplate, type Card, type CompanionReply, type Step, type View, type Workflow } from "@/lib/companion/actions";
import { parseControlCommand, type ControlCommand } from "@/lib/companion/commands";
import { buildWorkflow, type WorkflowId } from "@/lib/companion/workflows";
import { ELEMENTS, PAGES, getElement, pageForPath, validate, type ElementId, type PageId } from "@/lib/companion/registry";
import { BrowserSpeechToText, isLikelyEcho, type SpeechToText, type TextToSpeech } from "@/lib/companion/voice";
import { ServerTextToSpeech, createVoiceEngines } from "@/lib/companion/voice-server";
import { serverTranscribe } from "@/lib/companion/stt-server";
import { LocalSpeechToText, fixAccentMishearings, localWhisperSupported, onModelStatus, preloadWhisper, type ModelStatus } from "@/lib/companion/whisper-local";
import { setMicLevel } from "@/lib/companion/mic-level";
import { readVisibleText } from "@/lib/companion/look";
import { speechBegin, speechEnd, speechPart } from "@/lib/companion/speech-clock";
import { WakeListener, hasWakePhrase, parseWake } from "@/lib/companion/wake";
import { petReact } from "@/lib/companion/page-reactions";
import { waitForPet } from "@/lib/companion/pet-motion";
import { dbg } from "@/lib/companion/debug";
import { pageActivated } from "@/lib/companion/audio-out";
import { calShowsDay } from "@/lib/site/cal-layout";
import { BOOKING_EVENT, CAL_STEP_EVENT, assumeCalStep, closeBooking, driveBooking, isCalReady, openBooking, pointCalendar, type BookingMode, type CalStep } from "@/lib/site/booking";
import { answersQuestion, isBareYesNo, isNoise, looksLikeAttempt,
  addDaysYmd, cleanNotes, fetchSlots, hasBookingIntent, isNo, isYes, parseSpelledLetters, saysBookNow, looseSlot, parseBookingDate, pickOrdinal, parseBookingTime, parseSpokenEmail, parseSpokenName, pickSlot,
  sayDate, sayEmail, sayTime, sayUpcoming, todayYmd, wantsChange, type Slot, type SpokenTime,
} from "@/lib/companion/booking-voice";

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

/** One spoken booking: the pet collects day, time, name and email by voice and fills the calendar as it goes. */
interface BookConv {
  phase: "date" | "name" | "confirm_name" | "email" | "confirm_email" | "notes_ask" | "notes" | "confirm_book" | "done";
  /** The visitor pressed Confirm in the calendar themselves. */
  visitorBooked?: boolean;
  /** Last time a phrase wasn't an answer (and in which step): re-ask once, then listen quietly. */
  unclearPhase?: string;
  unclearAt?: number;
  /** The question being asked right now: an answer (or a newer question) makes the older one stop. */
  askId?: number;
  /** The last thing heard in this conversation. */
  heardText?: string;
  /** The "you're booked" ending has started (runs once). */
  finishing?: boolean;
  tz: string;
  busy: boolean;
  date?: string;
  time?: SpokenTime;
  slots?: Slot[];
  slot?: Slot;
  dayShown?: boolean;
  /** The month the calendar was last opened on (YYYY-MM). */
  shownMonth?: string;
  name?: string;
  pendingName?: string;
  nameShown?: boolean;
  notes?: string;
  notesShown?: boolean;
  notesDone?: boolean;
  email?: string;
  pendingEmail?: string;
  emailShown?: boolean;
  /** The visitor clicked a day / a time / typed a field themselves: the pup can't see which, so it moves on. */
  manualDay?: boolean;
  manualSlot?: boolean;
  nameDone?: boolean;
  emailDone?: boolean;
}

/** "Voice off" chosen with the speaker button. A new key: mutes saved by older versions (some by a
 *  misheard "stop talking") no longer silence Jano. */
const MUTE_KEY = "janus.pet.voiceoff";
/** Remembers that this browser has no working Web Speech service, so voice starts on local Whisper. */
const STT_KEY = "janus.pet.stt";
/** Hands-free "Okay Jano" is opt-in and remembered per visitor. */
/** Hands-free is on unless the visitor switched it off ("0"). A new key, so old automatic "off"s don't stick. */
const WAKE_KEY = "janus.pet.handsfree";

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

/** Clearly a request for something else than the booking in progress. */
const NEW_REQUEST = /\b(take me to|go to|bring me to|explain|tell me about|show me|tour|what (is|are|does|do|happens|exactly)|how (does|do|much|long))\b/i;

/** "paused": the visitor said "Okay Jano" in the middle of it. "Continue" carries on; silence resumes it. */
type RunStatus = "running" | "paused" | "waiting_input" | "waiting_action" | "error" | "done";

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
    /** Hands-free is on but waits for the first click on the page (browsers need it for sound). */
    wakeWaitingForClick: boolean;
    /** The hands-free microphone is open and hearing. */
    wakeLive: boolean;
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
    /** "Got it": puts the text box away. A booking goes on (Jano keeps listening for the answer). */
    dismiss(): void;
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

/** Shows a fade-in section (and any inside it) right away, with a quick fade and no slide. */
const showNow = (node: HTMLElement) => {
  const parts = [node.closest<HTMLElement>(".reveal"), ...node.querySelectorAll<HTMLElement>(".reveal")];
  for (const p of parts) if (p && !p.classList.contains("in")) p.classList.add("pet-shown", "in");
};
/** Everything on screen that hasn't faded in yet (the guide scrolled faster than the page noticed). */
const revealOnScreen = () => {
  for (const p of document.querySelectorAll<HTMLElement>(".reveal:not(.in)")) {
    const r = p.getBoundingClientRect();
    if (r.top < window.innerHeight && r.bottom > 0) p.classList.add("pet-shown", "in");
  }
};

/** Resolves as soon as a smooth scroll stops (or after `max` ms), instead of a fixed long wait. */
const scrollSettled = (max = 900) =>
  new Promise<void>((resolve) => {
    let last = window.scrollY;
    let still = 0;
    const started = Date.now();
    const tick = () => {
      const y = window.scrollY;
      still = Math.abs(y - last) < 0.5 ? still + 1 : 0;
      last = y;
      if (still >= 3 || Date.now() - started > max) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
const el = (id: string) => document.querySelector<HTMLElement>(`[data-companion="${id}"]`);

/** The element if a visitor could see and press it right now, else null. */
const shown = (node: HTMLElement | null) => {
  if (!node) return null;
  const r = node.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
  return getComputedStyle(node).visibility === "hidden" ? null : node;
};

/** Each page's link in the menu bar (its copy in the folded menu adds "-m"). */
const NAV_LINKS: Partial<Record<PageId, string>> = { home: "nav-logo", platform: "nav-platform", integrations: "nav-integrations", doctrine: "nav-doctrine", investors: "nav-investors" };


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
  const bookRef = useRef<BookConv | null>(null);
  /** When the last booking finished: the pup ignores echoes of "confirm and book" for a few seconds, so it can't start over. */
  const bookDoneAtRef = useRef(0);
  /** When the calendar last reported a finished booking. */
  const lastCalBookedRef = useRef(0);
  const beginBookingRef = useRef<(o?: { date?: string; time?: SpokenTime }) => void>(() => {});
  const pageRef = useRef(page);
  const viewRef = useRef<View | null>(null);
  const tokenRef = useRef(0);
  const lastSpokenRef = useRef<string | null>(null);
  const speakingTextRef = useRef<string | null>(null);
  const fields = useRef(new Map<ElementId, FieldHandle>());
  const fieldTimers = useRef(new Map<ElementId, ReturnType<typeof setTimeout>>());
  const tts = useRef<(TextToSpeech & { muted: boolean }) | null>(null);
  /** Goes up with every question and every interruption: an answer that arrives for an older one is dropped. */
  const askRef = useRef(0);
  /** What the visitor said while Jano was still asking a booking question. */
  const earlyAnswerRef = useRef<string | null>(null);
  /** The visitor said "Okay Jano" and is about to speak; `heldExpiredRef`: they said nothing in the end. */
  const heldRef = useRef(false);
  const heldExpiredRef = useRef(false);
  const stt = useRef<(SpeechToText & { onLevel?: (level: number) => void }) | null>(null);
  const msgId = useRef(0);
  const handleUtteranceRef = useRef<(t: string, source?: "voice" | "typed", addressed?: boolean) => void>(() => {});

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
  /** Puts the text box away once an answer is finished, so old words never hang around or come back. */
  const tidyRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cardsShownRef = useRef(false);
  cardsShownRef.current = bubbleCards.length > 0;

  const speak = useCallback(
    async (text: string, opts: { log?: boolean; state?: PetState } = {}) => {
      clearTimeout(tidyRef.current);
      dbg(`speak "${text.slice(0, 40)}" alreadySpeaking=${!!speakingTextRef.current}`);
      lastSpokenRef.current = text;
      speakingTextRef.current = text;
      if (opts.log !== false) addMessage("assistant", text);
      // Until the sound starts the pup keeps its thinking dots.
      setPetState((s) => (s === "thinking" ? s : "speaking"));
      speechBegin(text);
      // The words appear with the voice, not ahead of it. If the audio is unusually late, show them anyway.
      let shown = false;
      const show = () => {
        if (shown || speakingTextRef.current !== text) return;
        shown = true;
        setBubble(text);
        setPetState((s) => (s === "thinking" ? "speaking" : s));
      };
      const late = setTimeout(show, 5_000);
      await tts.current?.speak(text, {
        onPart: (from, to, ms) => {
          show();
          speechPart(text, from, to, ms);
        },
      });
      clearTimeout(late);
      show();
      speechEnd(text);
      if (speakingTextRef.current === text) speakingTextRef.current = null;
      // Another line has already taken over: its state stands.
      if (speakingTextRef.current) return;
      setPetState((s) => (s === "speaking" ? (opts.state ?? "idle") : s));
      // Said it: the box closes a moment later (data cards stay long enough to read). A tour or a booking
      // question keeps its box, because the visitor is still being shown something or asked something;
      // "On my way…" is over as soon as it is said.
      clearTimeout(tidyRef.current);
      tidyRef.current = setTimeout(
        () => {
          if (speakingTextRef.current) return;
          if (runRef.current || bookRef.current) {
            if (opts.state === "moving") setBubble((b) => (b === text ? null : b));
            return;
          }
          setBubble((b) => (b === text ? null : b));
          setBubbleCards([]);
          setTarget(null);
          setPetState((s) => (s === "listening" || s === "thinking" || s === "moving" ? s : "idle"));
        },
        cardsShownRef.current ? 9_000 : 1_200,
      );
    },
    [addMessage],
  );

  /** Lets the opening line ("On my way!") finish before the next one, so it is heard and not cut off. */
  const lineDone = async (alive: () => boolean) => {
    const start = Date.now();
    while (speakingTextRef.current && alive() && Date.now() - start < 6_000) await sleep(50);
  };

  const stopSpeaking = useCallback(() => {
    if (speakingTextRef.current) speechEnd(speakingTextRef.current);
    tts.current?.cancel();
    speakingTextRef.current = null;
  }, []);

  // ── Guide primitives ──
  /** The pup trots over to an element along the ground and stops under it; resolves once it has really arrived. */
  const flyTo = useCallback(async (id: string) => {
    setPetState("moving");
    setTarget(id as ElementId);
    await waitForPet(8_000);
    setPetState("pointing");
  }, []);

  /** Standing beside a link, the pup slowly lifts a paw and presses it: the link ripples as the paw comes down. */
  const tap = useCallback(async (node: HTMLElement) => {
    petReact("tap");
    await sleep(600); // the paw comes down
    node.classList.add("pet-tapped");
    setTimeout(() => node.classList.remove("pet-tapped"), 700);
    await sleep(650);
  }, []);

  const navigate = useCallback(
    async (to: PageId, opts: { returnHome?: boolean } = {}) => {
      if ((pageRef.current as string) === to) return;
      router.prefetch(PAGES[to as PageId].path); // loads while the pup flies over
      // Like a visitor would: fly to the page's link in the menu bar and tap it. If the links are
      // folded away behind the menu button (narrow screens), tap that first.
      const linkId = NAV_LINKS[to];
      let link = linkId ? shown(el(linkId)) : null;
      if (linkId && !link) {
        const menu = shown(el("nav-menu"));
        if (menu) {
          await flyTo("nav-menu");
          await tap(menu);
          menu.click();
          await sleep(220);
          link = shown(el(`${linkId}-m`));
          if (link) await flyTo(`${linkId}-m`);
        }
      } else if (link && linkId) await flyTo(linkId);
      const start = Date.now();
      if (link) {
        await tap(link);
        setTarget(null);
        link.click(); // a site link to one of the site's own pages: nothing is submitted or sent
      } else {
        setPetState("moving");
        router.push(PAGES[to as PageId].path);
      }
      while ((pageRef.current as string) !== to && Date.now() - start < 1_500) await sleep(40);
      if ((pageRef.current as string) !== to) router.push(PAGES[to as PageId].path);
      while ((pageRef.current as string) !== to && Date.now() - start < 12_000) await sleep(40);
      setTarget(null);
      if (opts.returnHome && link) {
        // Back to its own spot first, then it answers.
        setPetState("moving");
        await waitForPet(8_000);
        setPetState("idle");
      } else await sleep(200);
    },
    [router, flyTo, tap],
  );

  /** Move the pet to an element, scrolling it into the free band first. */
  const focus = useCallback(
    async (id: ElementId): Promise<boolean> => {
      const spec: { page: string } = ELEMENTS[id];
      if (spec.page !== "global" && spec.page !== pageRef.current) await navigate(spec.page as PageId);
      const node = await waitForElement(id);
      if (!node) return false;
      // Make sure what it is about to show is actually there: the site fades sections in as they
      // scroll into view, which lags behind the guide's scrolling.
      showNow(node);
      const inDialog = !!node.closest("[role=dialog]");
      const r = node.getBoundingClientRect();
      const topReserve = 110;
      const bottomReserve = runRef.current ? 150 : 80;
      // The highlight goes up straight away and rides along with the scroll; the pup sets off at once.
      setPetState("moving");
      setTarget(id);
      if (!inDialog && (r.top < topReserve || r.bottom > window.innerHeight - bottomReserve)) {
        const bandCentre = topReserve + (window.innerHeight - topReserve - bottomReserve) / 2;
        window.scrollBy({ top: r.top + Math.min(r.height, 320) / 2 - bandCentre, behavior: "smooth" });
        await scrollSettled();
        revealOnScreen();
      }
      await sleep(180);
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
        // "Take me to…": tap the link, walk back to its spot, then say what is on the page.
        await navigate(step.page as PageId, { returnHome: runRef.current?.workflow.id === "go_to_page" });
        await lineDone(alive);
        if (step.say && alive()) await speak(step.say);
        return "next";
      }
      case "show": {
        // The only thing the pet opens is the site's own booking calendar, like the demo buttons do.
        // Like a visitor: it walks to the "Schedule a Demo" button and taps it with its paw first.
        setPanelOpen(false);
        const button = shown(el("nav-schedule-demo")) ? "nav-schedule-demo" : shown(el("cta-schedule-demo")) ? "cta-schedule-demo" : null;
        if (button && alive()) {
          // Says where it's going as it sets off (unless it is already saying so).
          if (!speakingTextRef.current) void speak("On my way to book your demo!", { log: false, state: "moving" });
          await flyTo(button);
          if (alive()) await tap(el(button)!);
        }
        if (!alive()) return "end";
        const ready = waitForCal("ready", alive, 12_000);
        openBooking("modal");
        // Straight over to the calendar while it loads, rather than back to its corner first.
        setTarget(button ? "cal-booking" : null);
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
        await lineDone(alive);
        if (!alive()) return "next";
        await speak(step.say, { state: "pointing" });
        await sleep(150);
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
      // Get the journey's lines ready while the first one plays, so no step waits for its voice.
      current.workflow.steps.slice(index, index + 8).forEach((s, k) => {
        const line = "say" in s && typeof s.say === "string" && !s.say.includes("{{") ? s.say : "";
        if (line) tts.current?.prefetch?.(line, k === 0 ? 3 : 1);
      });
      for (let i = index; i < current.workflow.steps.length; i++) {
        if (!alive()) return;
        const step = current.workflow.steps[i]!;
        const after = current.workflow.steps[i + 1];
        if (after && "say" in after && typeof after.say === "string" && !after.say.includes("{{")) tts.current?.prefetch?.(after.say, 4);
        commitRun({ ...current, index: i, status: "running", offer: undefined, error: undefined });
        const outcome = await executeStep(step, i, alive);
        if (!alive()) return;
        if (outcome !== "next") return;
      }
      if (alive() && runRef.current?.status === "running") {
        const last = current.workflow.steps[current.workflow.steps.length - 1];
        await finish(last?.type === "show" || current.workflow.id === "go_to_page" ? undefined : "That's the tour! Ask me anything, or say book a demo.");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finish],
  );

  const cancel = useCallback(() => {
    tokenRef.current++;
    bookRef.current = null;
    // Over means over: without this the open mic went on taking whatever was said in the room as a question.
    wakeQuestionUntil.current = 0;
    heldRef.current = false;
    setWakeQuestion(false);
    tts.current?.cancel();
    speakingTextRef.current = null;
    commitRun(null);
    goHome();
  }, [goHome]);

  const dismiss = useCallback(() => {
    if (!bookRef.current) return cancel();
    tts.current?.cancel();
    speakingTextRef.current = null;
    setBubble(null);
  }, [cancel]);

  const startWorkflow = useCallback(
    (wf: Workflow, opts: { keepSpeech?: boolean } = {}) => {
      // Booking is a conversation by voice (or by clicking, the visitor's choice), never a click-and-wait tour.
      if (wf.id === "book_demo") return beginBookingRef.current();
      const problems = auditWorkflow(wf);
      if (problems.length) {
        console.warn("[companion] refused workflow", problems);
        addMessage("system", "I refused an unsafe or invalid plan.");
        return;
      }
      if (!opts.keepSpeech) stopSpeaking();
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
    if (r && (r.status === "error" || r.status === "paused")) return void runFrom(r.index);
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

  // ── Voice booking: "book it for 6th November 11 PM" ──
  // The calendar is a cross-origin iframe, so the pup can't click inside it. It walks to each part,
  // taps it with its paw, and reloads the calendar on that day / time / with that name and email
  // (Cal.com's own prefill). Every step offers both ways: say it, or do it yourself. The pup waits as
  // long as it takes (say "Okay Jano" any time to carry on) and never presses Confirm.
  const bookTouch = async (id: ElementId, alive: () => boolean) => {
    const node = await waitForElement(id, 3_000);
    if (!node || !alive()) return;
    await flyTo(id);
    if (alive()) await tap(node);
  };

  /** Until the calendar has loaded (again) and its days are drawn, 10 seconds at most. */
  const calSettled = async (alive: () => boolean) => {
    for (let i = 0; i < 100 && !isCalReady() && alive(); i++) await sleep(100);
    if (alive()) await sleep(300);
  };

  const bookAsk = async (conv: BookConv, line: string) => {
    conv.busy = false;
    earlyAnswerRef.current = null;
    const id = (conv.askId = (conv.askId ?? 0) + 1);
    // "Okay Jano" was just said: no question over the visitor while Jano is listening to them. What they
    // say next is handled on its own; only if they say nothing is the question asked after all.
    // Mid-sentence, or the words are still being worked out: find out first (a noisy room can't hold this up).
    for (let i = 0; i < 25 && wakeRef.current?.hearing; i++) {
      await sleep(100);
      if (bookRef.current !== conv || conv.busy || conv.askId !== id) return;
    }
    if (heldRef.current && wakeQuestionUntil.current) {
      dbg("booking: holding the question, the visitor is about to speak");
      while (wakeQuestionUntil.current) {
        await sleep(100);
        if (bookRef.current !== conv) return;
      }
      if (!heldExpiredRef.current) return;
    }
    heldRef.current = false;
    await speak(line, { state: "waiting" });
    // Answered while it was being asked: the answer is already being dealt with.
    if (bookRef.current !== conv || conv.busy || conv.askId !== id) return;
    // Answered before the question was finished: that counts, nobody should have to say it twice.
    const early = earlyAnswerRef.current as string | null;
    earlyAnswerRef.current = null;
    if (early && !conv.busy) {
      dbg("booking: using the answer given during the question");
      voiceTurnRef.current = true;
      return handleUtteranceRef.current(early);
    }
    dbg(`bookAsk done speaking; wake mic active=${!!wakeRef.current?.active} engine=${sttEngine}`);
    // Listen for the answer (the visitor can also click, or say "Okay Jano" later). With hands-free
    // on, the mic that is already open takes it: "Listening" shows at once and no second engine has to
    // start up. Otherwise the question mic opens, as for a tap.
    if (wakeRef.current?.active) {
      openAnswerWindowRef.current(30_000);
    } else if ((voiceTurnRef.current || wakeRef.current) && stt.current?.supported) {
      void stt.current.start();
      setPetState("listening");
    }
  };

  // Booking lines with a date, time or name in them can't be saved ahead like the fixed ones. Each is
  // prepared as soon as its words are known (while the pup walks, or while the visitor is still
  // answering), so the voice is ready when it's time to speak.
  const prepare = (line: string) => tts.current?.prefetch?.(line, 4);
  /** The same, once the line Jano needs right now has gone to the voice server first. */
  const prepareNext = (line: string) => void setTimeout(() => prepare(line), 700);
  // Said before a name or an address is read back. It is ready in advance, so Jano answers at once, and
  // the voice for the new words is made while it plays.
  const READ_BACK = "Got it. Let me read that back to you.";
  const timesLine = (day: Slot[], date: string) => {
    const times = day.map((s) => sayTime(s.h, s.m));
    const list = times.length > 1 ? `${times.slice(0, -1).join(", ")} and ${times[times.length - 1]}` : times[0]!;
    return `On ${sayDate(date)} I have ${list}. ${times.length > 1 ? "Tell me which one, or click it yourself." : "Say yes to book it, or click it yourself."}`;
  };
  const nameLine = (date: string, s: Slot) => `${sayDate(date, true)} at ${sayTime(s.h, s.m)}. Now your name. Tell me, first and last, or type it yourself and say done.`;
  const emailLine = (name?: string) => `${name ? `Thanks, ${name.split(" ")[0]}. ` : "Okay. "}Now your email. Say it like name at gmail dot com, or type it yourself and say done.`;
  const summaryLine = (date: string, s: Slot, name: string, email: string) =>
    `Here's your booking: ${sayDate(date, true)} at ${sayTime(s.h, s.m)}, for ${name}, ${sayEmail(email)}. Would you like to confirm and book this?`;

  const bookSettle = async (conv: BookConv): Promise<void> => {
    const alive = () => bookRef.current === conv;
    conv.busy = true;
    setBubble(null); // answered: the question goes away while the pup gets on with it
    try {
      if (!conv.manualSlot) {
        // 1. The day.
        if (!conv.date) {
          return await bookAsk(
            conv,
            conv.manualDay
              ? "Which day did you pick? Say the date and I'll pick the time for you, or just click a time yourself."
              : "Which day would you like? Tell me, like the tenth of December, or click one yourself. I'm listening.",
          );
        }
        if (!conv.dayShown) {
          const date = conv.date;
          let slots: Slot[] = [];
          const thisMonth = todayYmd().slice(0, 7);
          const monthEnd = addDaysYmd(`${addDaysYmd(`${thisMonth}-01`, 31).slice(0, 7)}-01`, -1);
          const thisMonthOpen = date.slice(0, 7) === thisMonth ? Promise.resolve(true) : fetchSlots(todayYmd(), monthEnd, conv.tz).then((x) => x.length > 0, () => true);
          try {
            slots = await fetchSlots(date, date, conv.tz);
          } catch {
            bookRef.current = null;
            setPetState("error");
            return await speak("I couldn't reach the calendar just now. Try again in a moment, or pick a day yourself.", { state: "error" });
          }
          if (!alive()) return;
          if (!slots.length) {
            conv.date = undefined;
            conv.time = undefined;
            let more = "";
            try {
              const up = await fetchSlots(todayYmd(), addDaysYmd(todayYmd(), 45), conv.tz);
              if (up.length) more = ` The next free times are ${sayUpcoming(up)}.`;
            } catch {
              /* the suggestion is a bonus */
            }
            if (!alive()) return;
            return await bookAsk(conv, `${date > addDaysYmd(todayYmd(), 300) ? `${sayDate(date)} has already passed this year.` : `Sorry, there are no free times on ${sayDate(date)}.`}${more} Which day suits you? Tell me, or click one yourself.`);
          }
          conv.slots = slots;
          if (!conv.time) prepare(timesLine(slots, date));
          if (!conv.name) for (const s of slots.slice(0, 3)) prepare(nameLine(date, s));
          // Wait for the calendar to finish loading, so the tap lands on a visible day grid.
          await calSettled(alive);
          if (!alive()) return;
          // The month on screen right now: the one the pup drove it to, else this month (Cal.com skips
          // ahead by itself when this month has no free times left).
          const today = todayYmd();
          const here = conv.shownMonth ?? (await thisMonthOpen ? today.slice(0, 7) : addDaysYmd(`${today.slice(0, 7)}-01`, 31).slice(0, 7));
          if (!alive()) return;
          const month = date.slice(0, 7);
          conv.shownMonth = month;
          conv.dayShown = true;
          const load = async () => {
            setTarget("cal-days");
            driveBooking({ date });
            pointCalendar({ date, month });
            await sleep(150);
            await calSettled(alive);
          };
          // Only ever taps a day that is really there. Already on screen: tap it, then the calendar opens it.
          // Otherwise the next-month arrow first, and the day once its month has appeared.
          const visible = calShowsDay(date, here, today);
          if (!visible) {
            pointCalendar({ date, month: here });
            if (month > here) await bookTouch("cal-next-month", alive);
            if (alive()) await load();
          } else pointCalendar({ date, month: here });
          if (!alive()) return;
          await bookTouch("cal-date-cell", alive);
          if (!alive()) return;
          pointCalendar({ date, month: visible ? here : month, picked: true });
          if (visible) {
            await sleep(250);
            if (alive()) await load();
            pointCalendar({ date, month, picked: true });
          }
          await sleep(250);
          if (!alive()) return;
        }
        // 2. The time.
        if (!conv.slot) {
          const day = conv.slots ?? [];
          const pick = conv.time ? pickSlot(day, conv.date, conv.time) : null;
          if (!pick) {
            const times = day.map((s) => sayTime(s.h, s.m));
            const list = times.length > 1 ? `${times.slice(0, -1).join(", ")} and ${times[times.length - 1]}` : times[0]!;
            const asked = conv.time;
            conv.time = undefined;
            await focus("cal-times");
            const how = times.length > 1 ? "Tell me which one, or click it yourself." : "Say yes to book it, or click it yourself.";
            return await bookAsk(
              conv,
              asked
                ? `I don't have ${sayTime(asked.h, asked.m)} on ${sayDate(conv.date)}. The free time${times.length > 1 ? "s are" : " is"} ${list}. ${how}`
                : timesLine(day, conv.date),
            );
          }
          conv.slot = pick;
          const slotIndex = Math.max(0, day.findIndex((x) => x.iso === pick.iso));
          pointCalendar({ date: conv.date, month: conv.shownMonth, slotIndex });
          await bookTouch("cal-times", alive);
          if (!alive()) return;
          pointCalendar({ date: conv.date, month: conv.shownMonth, slotIndex, picked: true });
          await sleep(500);
          if (!alive()) return;
          driveBooking({ date: conv.date, slot: pick.iso });
          // Ask for the name straight away while the form loads; the pup walks to the box when it appears.
          if (!conv.name && !conv.nameDone) {
            conv.phase = "name";
            prepareNext(READ_BACK);
            void waitForCal("form", alive, 10_000).then((ok) => ok && alive() && focus("cal-name"));
            return await bookAsk(conv, nameLine(conv.date, pick));
          }
          await waitForCal("form", alive, 8_000);
          await sleep(500);
          if (!alive()) return;
        }
      }
      // 3. The name.
      if (!conv.name && !conv.nameDone) {
        conv.phase = "name";
        await focus("cal-name");
        if (!alive()) return;
        return await bookAsk(conv, "Now your name. Tell me, first and last, or type it yourself and say done.");
      }
      if (conv.name && !conv.nameShown) {
        await bookTouch("cal-name", alive);
        if (!alive()) return;
        driveBooking({ name: conv.name });
        conv.nameShown = true;
        await sleep(1_400);
        if (!alive()) return;
      }
      // 4. The email.
      if (!conv.email && !conv.emailDone) {
        conv.phase = "email";
        prepareNext(READ_BACK);
        await focus("cal-email");
        if (!alive()) return;
        return await bookAsk(conv, emailLine(conv.name));
      }
      if (conv.email && !conv.emailShown) {
        await bookTouch("cal-email", alive);
        if (!alive()) return;
        driveBooking({ email: conv.email });
        conv.emailShown = true;
        await sleep(1_400);
        if (!alive()) return;
      }
      // 5. Notes (optional) and the final yes. Only when the pup knows every value itself; if the visitor
      // typed something, the pup can't read it back and leaves the final Confirm to them.
      if (conv.slot && conv.name && conv.email) {
        if (!conv.notesDone && conv.notes === undefined) {
          conv.phase = "notes_ask";
          await focus("cal-notes");
          if (!alive()) return;
          return await bookAsk(conv, "Would you like to add additional notes or anything? Say yes or no, or type them yourself and say done.");
        }
        if (conv.notes && !conv.notesShown) {
          await bookTouch("cal-notes", alive);
          if (!alive()) return;
          driveBooking({ notes: conv.notes });
          conv.notesShown = true;
          await sleep(1_400);
          if (!alive()) return;
        }
        conv.phase = "confirm_book";
        await focus("cal-confirm");
        if (!alive()) return;
        return await bookAsk(
          conv,
          summaryLine(conv.date!, conv.slot, conv.name, conv.email),
        );
      }
      conv.phase = "done";
      conv.busy = false;
      await focus("cal-confirm");
      if (!alive()) return;
      await speak("Everything is filled in. Check the details, then press Confirm yourself to book it.", { state: "pointing" });
      void waitForCal("booked", () => bookRef.current === conv || el("cal-booking") !== null, 30 * 60_000).then(async (ok) => {
        if (!ok || bookRef.current !== conv) return;
        await finishBooking(conv);
      });
    } finally {
      if (bookRef.current === conv && conv.phase !== "done") conv.busy = false;
    }
  };

  /** The meeting is booked: celebrate, close the calendar and go back to normal on the page. */
  const finishBooking = async (conv: BookConv, when?: string) => {
    if (conv.finishing) return;
    conv.finishing = true;
    bookDoneAtRef.current = Date.now();
    bookRef.current = null;
    // Nothing still listening for an answer in this conversation.
    wakeQuestionUntil.current = 0;
    setWakeQuestion(false);
    setTarget(null);
    setPetState("celebrating");
    const first = conv.name ? `, ${conv.name.split(" ")[0]}` : "";
    const line = `OK, your meeting is booked${first}!${when ? ` ${when}.` : ""} The invite is on its way to your email.`;
    const closing = sleep(2_500).then(() => closeBooking());
    await speak(line, { state: "celebrating" });
    await closing;
    bookRef.current = null;
    bookDoneAtRef.current = Date.now();
    setTarget(null);
    setPetState("idle");
    // Back to normal: the home page, at the top, where the pup sits in its usual spot.
    if ((pageRef.current as string) !== "home") router.push("/");
    else window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /** The pup presses Confirm for the visitor and books the meeting through the server, then celebrates. */
  const bookNow = async (conv: BookConv) => {
    const alive = () => bookRef.current === conv;
    if (!conv.slot || !conv.name || !conv.email) return;
    if (conv.visitorBooked || conv.finishing) return;
    const slot = conv.slot;
    conv.busy = true;
    conv.phase = "done";
    void speak("OK, confirming the booking.", { log: false, state: "moving" });
    let ok = false;
    let status = 0;
    let message = "";
    // The request goes out while the pup walks to Confirm, so nothing waits on the walk.
    const request = (async () => {
    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ start: slot.iso, name: conv.name, email: conv.email, notes: conv.notes || undefined, timeZone: conv.tz }),
      });
      status = res.status;
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      ok = !!(res.ok && body?.ok);
      message = body?.message ?? "";
    } catch {
      message = "I couldn't reach the server.";
    }
    })();
    await bookTouch("cal-confirm", alive);
    if (!alive()) return;
    setPetState("thinking");
    await request;
    if (!alive() || conv.finishing) return;
    if (ok) {
      const when = `${sayDate(conv.date!, true)} at ${sayTime(slot.h, slot.m)}`;
      driveBooking({ confirmed: when });
      return void (await finishBooking(conv, when));
    }
    conv.busy = false;
    if (status === 409 && (conv.visitorBooked || Date.now() - lastCalBookedRef.current < 120_000)) {
      // Taken by this very booking (the visitor pressed Confirm themselves a moment ago): done.
      return void (await finishBooking(conv));
    }
    // Whatever went wrong, never start over from "Which day…": the form is filled in on screen, so the
    // visitor can press Confirm there, and the pup notices when the calendar reports it booked.
    conv.phase = "done";
    driveBooking({ sync: true });
    setPetState("error");
    await speak("I couldn't book it from here. Everything is filled in, so please press Confirm in the calendar, and I'll wait.", { state: "pointing" });
    dbg(`booking via server failed (${status}): ${message}`);
    void focus("cal-confirm");
  };

  /** Starts a booking conversation: walks to the demo button and opens the calendar, unless it is already open. */
  const beginBooking = (o: { date?: string; time?: SpokenTime } = {}) => {
    if (runRef.current) cancel();
    stopSpeaking();
    setPanelOpen(false);
    const fresh: BookConv = { phase: "date", tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", busy: true, date: o.date, time: o.time };
    bookRef.current = fresh;
    // Prepared while the pup walks over (behind "On my way", which is said first).
    const prepareQuestion = () => !fresh.date && tts.current?.prefetch?.("Which day would you like? Tell me, like the tenth of December, or click one yourself. I'm listening.", 3);
    void (async () => {
      const alive = () => bookRef.current === fresh;
      if (document.querySelector(".cal-dropdown")) {
        // The small drop-down under the menu has nothing the pup can point at: use the pop-up calendar.
        openBooking("modal");
        await sleep(200);
      } else if (!el("cal-booking")) {
        const button = shown(el("nav-schedule-demo")) ? "nav-schedule-demo" : shown(el("cta-schedule-demo")) ? "cta-schedule-demo" : null;
        if (button) {
          void speak("On my way to book your demo!", { log: false, state: "moving" });
          prepareQuestion();
          await flyTo(button);
          if (alive()) await tap(el(button)!);
        }
        if (!alive()) return;
        openBooking("modal");
        setTarget(button ? "cal-booking" : null);
        await sleep(200);
      }
      prepareQuestion();
      await lineDone(alive);
      // The question comes the moment the calendar opens, while it is still loading.
      if (alive()) await bookSettle(fresh);
    })();
  };
  beginBookingRef.current = beginBooking;

  /**
   * The visitor picked the time in the calendar themselves, so the pup doesn't know which one and can't
   * fill the form for them (reloading it would lose their choice). It points at the form, says so,
   * and waits for the calendar to report the booking.
   */
  const manualForm = async (conv: BookConv) => {
    conv.manualSlot = true;
    conv.phase = "done";
    conv.busy = false;
    await focus("cal-name");
    if (bookRef.current !== conv) return;
    await speak("You picked a time. Type your name and email in the form, then press Confirm. I'll wait right here.", { state: "pointing" });
  };

  /** Keeps the answer window open without saying anything. */
  const keepListening = (conv: BookConv) => {
    conv.busy = false;
    heldRef.current = false;
    if (wakeRef.current?.active) openAnswerWindowRef.current(30_000);
    else if (stt.current?.supported) {
      void stt.current.start();
      setPetState("listening");
    }
  };
  /**
   * Heard something that isn't an answer to this question (often a video or people talking nearby):
   * ask again once, then just keep listening quietly, so the pup never repeats itself in a loop.
   */
  const unclear = (conv: BookConv, line: string) => {
    dbg(`booking: not an answer in phase ${conv.phase}`);
    // Talk that wasn't meant for Jano, or room noise: no "I didn't catch that", just keep listening.
    if (conv.heardText && !looksLikeAttempt(conv.phase, conv.heardText)) return keepListening(conv);
    if (conv.unclearPhase === conv.phase && Date.now() - (conv.unclearAt ?? 0) < 90_000) return keepListening(conv);
    conv.unclearPhase = conv.phase;
    conv.unclearAt = Date.now();
    conv.busy = true;
    void bookAsk(conv, line);
  };

  /** Returns true when the booking conversation took the utterance. */
  const bookingUtterance = (text: string): boolean => {
    const conv = bookRef.current;
    if (conv?.busy) return true; // the pup is walking over: ignore echoes and chatter
    const date = parseBookingDate(text);
    const time = parseBookingTime(text);

    if (!conv || conv.phase === "done") {
      // Just booked: "confirm and book it" echoing back must not start a new booking.
      if (!conv && Date.now() - bookDoneAtRef.current < 20_000) return true;
      const calendarOpen = !!el("cal-booking");
      const bookingVerb = /\b(book|schedule|reserve)\b/i.test(text) && !!(date || time);
      if (!(hasBookingIntent(text) || bookingVerb || (calendarOpen && (date || time)))) return false;
      beginBooking({ date: date ?? undefined, time: time ?? undefined });
      return true;
    }

    conv.heardText = text;
    if (isNoise(text)) {
      dbg("booking: only room noise, still listening");
      keepListening(conv);
      return true;
    }
    const norm = text.toLowerCase();
    const cmd = parseControlCommand(text);

    // "I'll do it myself": the pup waits quietly. The visitor clicks or types, then says done or "Okay Jano".
    if (/\b(myself|my own|i'?ll (type|do|fill|enter|click|pick|choose)|i will (type|do|fill|enter|click|pick|choose)|let me (type|do|click|pick|choose|fill))\b/.test(norm)) {
      conv.busy = false;
      void speak(conv.phase === "date" ? "Sure, go ahead and click. Say done once you've picked a time, or Okay Jano and tell me." : "Sure, take your time. Say done when it's filled in, or Okay Jano and tell me.", { state: "waiting" });
      return true;
    }

    // "Different day", "change the time": go back to the day, keep the name and email.
    if (wantsChange(text)) {
      conv.phase = "date";
      conv.date = date ?? undefined; // "change it to the 8th" already says which
      conv.time = time ?? undefined;
      conv.shownMonth = undefined;
      conv.slots = undefined;
      conv.slot = undefined;
      conv.dayShown = false;
      conv.manualDay = false;
      conv.manualSlot = false;
      conv.nameShown = false;
      conv.emailShown = false;
      conv.notesShown = false;
      driveBooking("reset");
      void bookSettle(conv);
      return true;
    }

    const isDone = cmd?.kind === "next" || (norm.split(/\s+/).length <= 7 && /\b(done|finished|filled|typed|entered|completed)\b/.test(norm));
    switch (conv.phase) {
      case "date":
        // The visitor clicked a day and a time themselves and says so: the pup carries on from the details form.
        if (isDone && !date && !time && conv.manualDay) {
          assumeCalStep("form");
          void manualForm(conv);
          return true;
        }
        if (date) {
          conv.date = date;
          conv.slot = undefined;
          conv.slots = undefined;
          conv.dayShown = false;
          conv.manualSlot = false;
        }
        if (time) conv.time = time;
        // The day is up and the times are on screen: "book it", "the first one", "130 PM" all pick a time.
        if (conv.dayShown && !conv.slot && conv.slots?.length && !date && !time && conv.date) {
          const day = conv.slots;
          const pick =
            looseSlot(day, conv.date, text) ??
            (day.length === 1 && (cmd?.kind === "confirm" || /\b(book|that|only|sure|fine|works|schedule)\b/.test(norm)) ? day[0]! : null) ??
            (() => {
              const i = pickOrdinal(text, day.length);
              return i === null ? null : day[i]!;
            })();
          if (pick) conv.time = { h: pick.h, m: pick.m, exact: true };
        }
        if (!date && !time && !conv.time) {
          unclear(conv, conv.dayShown ? "Tell me which time, or click it yourself." : "Which day would you like? Say a date like the tenth of December, or click one yourself.");
          return true;
        }
        void bookSettle(conv);
        return true;
      case "name":
      case "confirm_name": {
        if (isDone) {
          conv.nameDone = true;
          if (conv.pendingName) driveBooking({ name: undefined }); // they typed it themselves
          conv.pendingName = undefined;
          void bookSettle(conv);
          return true;
        }
        if (conv.phase === "confirm_name" && conv.pendingName && (cmd?.kind === "confirm" || isYes(text))) {
          conv.name = conv.pendingName;
          conv.pendingName = undefined;
          void bookSettle(conv);
          return true;
        }
        if (conv.phase === "confirm_name" && (cmd?.kind === "decline" || isNo(text))) {
          conv.phase = "name";
          conv.pendingName = undefined;
          conv.nameShown = false;
          driveBooking({ name: undefined });
          conv.busy = true;
          void bookAsk(conv, "No problem. Spell it for me letter by letter, like A, D, I, T, Y, A, and say space between first and last name. Or type it yourself and say done.");
          return true;
        }
        // "Yes, that's right" is not a name.
        const name = /^\W*(yes|yeah|yep|yup|no|nope|sure|correct|right|okay|ok|that'?s (right|correct|it))\b/i.test(text) && !/\bname\b/i.test(text) ? null : parseSpokenName(text);
        if (name && !validate("person-name", name)) {
          if (parseSpelledLetters(text)) {
            // Spelled letter by letter: that is exactly what was meant.
            conv.name = name;
            conv.pendingName = undefined;
            conv.nameShown = false;
            void bookSettle(conv);
          } else {
            conv.pendingName = name;
            conv.phase = "confirm_name";
            conv.busy = true;
            // Typed while it is read back, so a "yes" moves straight on to the email.
            driveBooking({ name });
            conv.nameShown = true;
            petReact("tap");
            prepareNext(emailLine(name));
            void bookAsk(conv, `${READ_BACK} I heard ${name}. Is that right? Say yes, or no and spell it for me.`);
          }
          return true;
        }
        unclear(conv, conv.phase === "confirm_name" ? "Please say yes if the name is right, or no to spell it." : "I didn't catch your name. Say it again, or spell it letter by letter, or type it yourself and say done.");
        return true;
      }
      case "notes_ask": {
        if (isDone || isNo(text) || cmd?.kind === "decline") {
          conv.notesDone = true;
          void bookSettle(conv);
          return true;
        }
        if (isYes(text) && text.trim().split(/\s+/).length <= 4) {
          conv.phase = "notes";
          conv.busy = true;
          void (async () => {
            await focus("cal-notes");
            if (bookRef.current === conv) await bookAsk(conv, "OK, what should I write?");
          })();
          return true;
        }
        unclear(conv, "Would you like to add notes? Say yes or no.");
        return true;
      }
      case "notes": {
        if (isDone || isNo(text) || cmd?.kind === "decline") {
          conv.notesDone = true;
          void bookSettle(conv);
          return true;
        }
        const note = cleanNotes(text);
        if (note) {
          conv.notes = note;
          void bookSettle(conv);
          return true;
        }
        unclear(conv, "What should I write? Say it, or say never mind to skip.");
        return true;
      }
      case "confirm_book": {
        // A real booking follows: only a clear, short instruction counts, never "book it" inside other talk.
        if ((saysBookNow(text) && (isYes(text) || text.trim().split(/\s+/).length <= 8)) || cmd?.kind === "confirm") {
          void bookNow(conv);
          return true;
        }
        conv.busy = true;
        if (isNo(text) || cmd?.kind === "decline") {
          void (async () => {
            await speak("Okay, I won't book it. Say confirm and book whenever you're ready, or press Confirm yourself.", { state: "waiting" });
            conv.busy = false;
          })();
        } else {
          conv.busy = false;
          unclear(conv, "Would you like to confirm and book this? Say yes or no.");
        }
        return true;
      }
      case "email":
      case "confirm_email": {
        if (isDone) {
          conv.emailDone = true;
          if (conv.pendingEmail) driveBooking({ email: undefined }); // they typed it themselves
          conv.pendingEmail = undefined;
          void bookSettle(conv);
          return true;
        }
        const corrected = parseSpokenEmail(text);
        if (conv.phase === "confirm_email" && conv.pendingEmail && (!corrected || corrected === conv.pendingEmail) && (cmd?.kind === "confirm" || isYes(text))) {
          conv.email = conv.pendingEmail;
          conv.pendingEmail = undefined;
          void bookSettle(conv);
          return true;
        }
        if (conv.phase === "confirm_email" && !corrected && (cmd?.kind === "decline" || isNo(text))) {
          conv.phase = "email";
          conv.pendingEmail = undefined;
          conv.emailShown = false;
          driveBooking({ email: undefined });
          conv.busy = true;
          void bookAsk(conv, "No problem. Say it again slowly, spelling the part before the at sign letter by letter if you like, like a d i t y a at gmail dot com. Or type it yourself and say done.");
          return true;
        }
        const email = corrected;
        if (email) {
          conv.busy = true;
          conv.pendingEmail = email;
          conv.phase = "confirm_email";
          // Typed while it is read back, so a "yes" moves straight on to the next question.
          driveBooking({ email });
          conv.emailShown = true;
          petReact("tap");
          if (conv.slot && conv.name && conv.date) prepareNext(summaryLine(conv.date, conv.slot, conv.name, email));
          void bookAsk(conv, `${READ_BACK} I heard ${sayEmail(email)}. Is that right?`);
        } else if (conv.phase === "confirm_email") unclear(conv, "Please say yes if the email is right, or no to say it again.");
        else unclear(conv, "I didn't catch an email. Say it slowly, like name at gmail dot com, or type it yourself and say done.");
        return true;
      }
    }
    return false;
  };
  const bookingUtteranceRef = useRef(bookingUtterance);
  bookingUtteranceRef.current = bookingUtterance;

  // The visitor clicked in the calendar themselves: the pup notices and carries on from there.
  const calStepRef = useRef<(step: CalStep) => void>(() => {});
  calStepRef.current = (step) => {
    const conv = bookRef.current;
    // The visitor pressed Confirm in the calendar themselves, at any point: it's booked. Finish here,
    // instead of booking the same time again (which failed and started over with "Which day…").
    if (step === "booked") {
      lastCalBookedRef.current = Date.now();
      if (conv && !conv.finishing) {
        conv.visitorBooked = true;
        void finishBooking(conv);
      }
      return;
    }
    if (!conv || conv.phase !== "date") return;
    // Mid-sentence or walking: handle the click as soon as the pup is free (never drop it).
    if (conv.busy) {
      const started = Date.now();
      const retry = () => {
        if (bookRef.current !== conv || conv.phase !== "date") return;
        if (conv.busy && Date.now() - started < 20_000) return void setTimeout(retry, 400);
        calStepRef.current(step);
      };
      return void setTimeout(retry, 400);
    }
    dbg(`booking: visitor clicked in the calendar (${step})`);
    // They clicked a time themselves: the details form is open. Carry on with the name.
    if (step === "form") {
      const only = conv.dayShown && conv.slots?.length === 1 && conv.date ? conv.slots[0]! : null;
      if (only) {
        // Only one time that day, so it's the one they picked: the pup can still fill in and book.
        conv.slot = only;
        conv.time = { h: only.h, m: only.m, exact: true };
        driveBooking({ date: conv.date!, slot: only.iso });
        void bookSettle(conv);
      } else void manualForm(conv);
      return;
    }
    if (step === "date" && !conv.dayShown && !conv.manualDay) {
      conv.manualDay = true;
      conv.busy = true;
      void bookAsk(conv, "Nice, you picked a day. Now click a time and say done, or tell me the day and time and I'll pick it.");
    }
  };
  useEffect(() => {
    const on = (e: Event) => calStepRef.current((e as CustomEvent<{ step: CalStep }>).detail.step);
    window.addEventListener(CAL_STEP_EVENT, on);
    return () => window.removeEventListener(CAL_STEP_EVENT, on);
  }, []);

  // The visitor opened the demo calendar themselves ("Schedule a Demo", "Speak with our team"):
  // the pup comes over and helps, unless it is already in the middle of something.
  const helpWithBookingRef = useRef<(mode: BookingMode) => void>(() => {});
  helpWithBookingRef.current = (mode) => {
    if (runRef.current || speakingTextRef.current || bookRef.current) return;
    setPanelOpen(false);
    // Right away, while the calendar loads: it perks up and says it'll help.
    petReact("hop", "Let me help you book!");
    // Right away, while the calendar is still loading.
    beginBookingRef.current();
  };
  useEffect(() => {
    const onOpen = (e: Event) => {
      const mode = (e as CustomEvent<{ mode: BookingMode | null }>).detail.mode;
      if (!mode) {
        bookRef.current = null;
        // Closed: the pup stops pointing at a calendar that is gone.
        if (!runRef.current) setTarget((t) => (t?.startsWith("cal-") ? null : t));
        return;
      }
      setTimeout(() => helpWithBookingRef.current(mode), 0);
    };
    window.addEventListener(BOOKING_EVENT, onOpen);
    return () => window.removeEventListener(BOOKING_EVENT, onOpen);
  }, []);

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
      if (reply.workflow?.id === "book_demo") {
        const said = utterance ?? "";
        return beginBookingRef.current({ date: parseBookingDate(said) ?? undefined, time: parseBookingTime(said) ?? undefined });
      }
      if (reply.workflow) {
        if (runRef.current) cancel();
        // The popup steps aside so the pet can point at the page.
        setPanelOpen(false);
        const first = reply.workflow.steps[0]?.type;
        if (first === "navigate_to_page" || first === "show") {
          // "On my way!" while it sets off, not before.
          const said = speak(reply.speech, { log: false, state: "moving" });
          startWorkflow(reply.workflow, { keepSpeech: true });
          await said;
        } else {
          await speak(reply.speech, { log: false });
          startWorkflow(reply.workflow);
        }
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
      const ask = ++askRef.current;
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
        const reply = (await res.json()) as CompanionReply;
        if (ask !== askRef.current) return; // the visitor has asked something else meanwhile
        await handleReply(reply, utterance);
      } catch (e) {
        if (ask !== askRef.current) return;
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

  const setMuted = useCallback((m: boolean, persist = true) => {
    setMutedState(m);
    // A mute said out loud lasts until the page reloads (the always-on mic can mishear "stop talking");
    // only the speaker button is remembered.
    if (persist || !m) {
      try {
        localStorage.setItem(MUTE_KEY, m ? "1" : "0");
      } catch {
        /* per-visitor convenience only */
      }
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
          if (r || bookRef.current) cancel();
          else {
            stopSpeaking();
            goHome();
          }
          return true;
        case "mute":
          setMuted(true, false);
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
    (raw: string, source: "voice" | "typed" = "voice", addressed = false) => {
      // "Okay Jano, …" said into the open mic: the name is a greeting, not part of the question.
      const named = parseWake(raw);
      const text = (named.woke ? named.rest : raw).trim();
      if (named.woke && !text) return void petReact("hi", "Yes?");
      if (!text) return;
      const speaking = speakingTextRef.current;
      const cmd = parseControlCommand(text);
      if (speaking) {
        if (cmd?.kind === "stop" || cmd?.kind === "mute") return void handleControl(cmd);
        // Said after "Okay Jano": certainly the visitor, even when it repeats Jano's words ("explain that again").
        if (source === "voice" && !named.woke && !addressed && isLikelyEcho(text, speaking)) return;
        stopSpeaking();
      }
      addMessage("user", text);
      if (cmd && handleControl(cmd)) return;
      // A new request in the middle of a tour replaces the tour.
      if (runRef.current?.status === "paused") cancel();
      // "Okay Jano, take me to…" in the middle of a booking: leave the calendar and do that instead.
      if ((named.woke || addressed) && bookRef.current && NEW_REQUEST.test(text) && !hasBookingIntent(text) && !parseBookingDate(text)) {
        cancel();
        closeBooking();
        bookDoneAtRef.current = 0;
      }
      if (bookingUtteranceRef.current(text)) return;
      if (offerSpokenValue(text)) return;
      // The demo calendar is open: Jano doesn't start explaining something else unless called by name.
      if (source === "voice" && !named.woke && !addressed && document.querySelector('[data-companion="cal-booking"]')) {
        dbg("ignored while the calendar is open: not addressed to Jano");
        setPetState((s) => (s === "listening" || s === "thinking" ? "idle" : s));
        return;
      }
      void send(text);
    },
    [addMessage, cancel, handleControl, offerSpokenValue, send, stopSpeaking],
  );
  handleUtteranceRef.current = handleUtterance;

  // ── Voice wiring ──
  useEffect(() => {
    let disposed = false;
    // Jano's own voice from the very first line. (It used to begin with the browser's built-in voice until
    // the site had answered, which Dia keeps silent: the first command after a refresh had text only.)
    const voice = new ServerTextToSpeech();
    tts.current = voice;
    const unlock = () => voice.prime();
    const gestures = ["pointerdown", "pointerup", "keydown"] as const;
    gestures.forEach((g) => window.addEventListener(g, unlock));
    try {
      if (localStorage.getItem(MUTE_KEY) === "1") {
        voice.muted = true;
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
        // One request to the speech server failed. Stay with it: the in-browser model is a big download,
        // slows the laptop down and hears far worse.
        if (kind === "other" && sttEngineRef.current === "server") {
          setPetState((s) => (s === "thinking" ? "idle" : s));
          setMicError("I missed that one. Please say it again.");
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
      if (sttEngineRef.current === "local" || !localWhisperSupported()) return;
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
    const engines = createVoiceEngines();
    dbg(`page loaded; clicked=${navigator.userActivation?.hasBeenActive}`);
    void engines.then((v) => {
      dbg(`voice engines ready: tts=${v.kind.tts} stt=${v.kind.stt}; Jano speaking right now=${!!speakingTextRef.current}`);
      if (disposed) return;
      // This site has no voice server at all: the browser's own voice is all there is.
      if (v.kind.tts === "browser") {
        v.tts.muted = voice.muted;
        voice.cancel();
        tts.current = v.tts;
      }
      if (v.kind.stt === "server") {
        // A server Whisper is configured (e.g. on a Colab GPU): best accuracy, no model in the browser.
        stt.current?.stop();
        wire(new LocalSpeechToText({ transcribe: serverTranscribe }));
        setSttEngine("server");
      }
      setVoiceKnown(true);
    });
    fetch("/api/companion")
      .then((r) => r.json())
      .then((d) => setEngine(d.engine))
      .catch(() => {});
    return () => {
      disposed = true;
      offModel();
      gestures.forEach((g) => window.removeEventListener(g, unlock));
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
      if (localStorage.getItem(WAKE_KEY) !== "0") setWakeState(true);
    } catch {
      setWakeState(true);
    }
  }, []);

  // The microphone opens straight away if the visitor already allowed it; otherwise on their first
  // click or key press, so the permission prompt never appears out of nowhere.
  // "Okay Jano" starts listening after the visitor's first click or key press on the page. Browsers
  // only let a page play sound after such a click, so listening before it would mean Jano hears the
  // command but can't answer out loud (it did exactly that in Dia and Safari).
  const [micReady, setMicReady] = useState(false);
  /** The site has said which speech engine to use. Listening before that opened the wrong one first. */
  const [voiceKnown, setVoiceKnown] = useState(false);
  const [wakeLive, setWakeLive] = useState(false);
  const missedRef = useRef(0);
  useEffect(() => {
    if (!wake || micReady) return;
    const ready = () => setMicReady(true);
    if (pageActivated()) return ready();
    window.addEventListener("pointerdown", ready, { once: true });
    window.addEventListener("keydown", ready, { once: true });
    return () => {
      window.removeEventListener("pointerdown", ready);
      window.removeEventListener("keydown", ready);
    };
  }, [wake, micReady]);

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
      setWakeState(false); // for this visit only
      return;
    }
    l.onHeard = (raw) => {
      dbg(`wake mic heard "${raw.slice(0, 40)}"`);
      missedRef.current = 0;
      setMicError(null);
      const text = fixAccentMishearings(raw);
      const named = parseWake(text);
      if (named.woke) return handleWakeRef.current(named.rest);
      if (Date.now() < wakeQuestionUntil.current) {
        // The question after "Okay Jano".
        wakeQuestionUntil.current = 0;
        setWakeQuestion(false);
        voiceTurnRef.current = true;
        setPanelOpen(false);
        // Right after "Okay Jano" it is meant for Jano; after a booking question it is an answer to that.
        handleUtteranceRef.current(text, "voice", heldRef.current);
      } else if (bookRef.current && !bookRef.current.busy) {
        // Nobody has to wait for the end of a booking question. But only a real answer to it counts: other
        // talk used to be taken for one, and Jano complained that it "didn't catch" something never said.
        const conv = bookRef.current;
        const speaking = speakingTextRef.current;
        // The questions contain "say yes", so a plain "yes" must not be mistaken for Jano's own echo.
        const echo = isLikelyEcho(text, speaking) && !(isBareYesNo(text) && conv.phase !== "confirm_book");
        if (echo || !answersQuestion(conv.phase, text, conv.dayShown)) return dbg(`booking: ignored in phase ${conv.phase} (not an answer)`);
        if (conv.phase === "confirm_book") {
          // The last yes books a real meeting: it counts once the details have been read out.
          if (speaking) earlyAnswerRef.current = text;
          return;
        }
        dbg(`booking: answered ${speaking ? "during" : "after"} the question`);
        conv.askId = (conv.askId ?? 0) + 1;
        stopSpeaking();
        voiceTurnRef.current = true;
        handleUtteranceRef.current(text);
      }
    };
    l.onLive = (on) => {
      setWakeLive(on);
      if (on && sttEngine === "server") void fetch("/api/voice").catch(() => {}); // keeps the speech server warm
    };
    // "Okay Jano" while Jano is talking or on its way somewhere: stop at once and listen. The rest of the
    // sentence ("…take me to integrations") follows through onHeard.
    l.spotWhile = () => (!!speakingTextRef.current && !hasWakePhrase(speakingTextRef.current)) || runRef.current?.status === "running";
    l.onSpot = () => {
      dbg(`interrupted while saying "${speakingTextRef.current?.slice(0, 40) ?? ""}"`);
      interruptRef.current();
      petReact("hi", "Yes?");
      heldRef.current = true;
      heldExpiredRef.current = false;
      openAnswerWindowRef.current(10_000);
    };
    l.onInterim = (t) => {
      if (t === "Transcribing…" && Date.now() < wakeQuestionUntil.current) setPetState("thinking");
    };
    l.onLevel = (level) => {
      if (Date.now() < wakeQuestionUntil.current) setMicLevel(level);
    };
    l.onError = (kind) => {
      // The speech server didn't answer: keep using it (it is back within moments, or `npm run colab` restarts it).
      if (kind === "other" && sttEngine === "server") {
        dbg(`speech server missed a phrase (${missedRef.current + 1} in a row)`);
        if (++missedRef.current >= 2) setMicError("My hearing is reconnecting. Give me a few seconds, then try again.");
        return;
      }
      // Browser speech can't reach its servers here: switch to another engine instead of going deaf.
      if ((kind === "network" || kind === "unsupported") && sttEngine === "browser") return fallbackToLocalRef.current();
      if (kind === "not-allowed") {
        setMicError("Microphone access is blocked, so I can't listen for “Okay Jano”. Allow it in the address bar.");
        setWakeState(false); // for this visit only: it tries again next time
      }
    };
    wakeRef.current = l;
    return () => {
      l.stop();
      if (wakeRef.current === l) wakeRef.current = null;
    };
  }, [wake, sttEngine]);

  // The wake listener steps aside while the question mic is open, so they never fight over the mic.
  const handoverRef = useRef(false);
  const questionOpen = listening || handsFree || interim === "Transcribing…";
  useEffect(() => {
    const l = wakeRef.current;
    if (!l) return;
    if (wake && micReady && voiceKnown && !questionOpen) {
      // Straight away after the click; a short gap only when taking the microphone over from the question.
      const t = setTimeout(() => l.start(), handoverRef.current ? 350 : 0);
      return () => clearTimeout(t);
    }
    if (questionOpen) handoverRef.current = true;
    l.stop();
  }, [wake, micReady, voiceKnown, questionOpen, sttEngine]);

  /** The visitor spoke up: Jano stops talking, and a tour waits for what they want. */
  const interruptRef = useRef<() => void>(() => {});
  interruptRef.current = () => {
    askRef.current++;
    stopSpeaking();
    // Listening now: what was said before is over.
    clearTimeout(tidyRef.current);
    setBubble(null);
    setBubbleCards([]);
    const r = runRef.current;
    if (r?.status !== "running") return;
    tokenRef.current++; // the step that was playing goes no further
    commitRun({ ...r, status: "paused" });
  };

  handleWakeRef.current = (rest: string) => {
    interruptRef.current();
    // Wake up (even from a nap), perk up and say hello.
    petReact("hi", "Yes? I'm listening");
    const words = rest.split(/\s+/).filter(Boolean).length;
    if (words >= 2 || parseControlCommand(rest)) {
      // "Okay Jano, what does Janus do?" in one breath: answer it straight away.
      voiceTurnRef.current = true;
      setPanelOpen(false);
      wakeQuestionUntil.current = 0;
      setWakeQuestion(false);
      handleUtteranceRef.current(rest, "voice", true);
      return;
    }
    // Just the name: the same open mic now listens for the question (for up to 10 seconds).
    heldRef.current = true;
    heldExpiredRef.current = false;
    openAnswerWindowRef.current(10_000);
  };

  /** The always-on mic takes the next phrase as the answer ("Listening" shows, nothing else to open). */
  const answerTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const openAnswerWindowRef = useRef<(ms: number) => void>(() => {});
  openAnswerWindowRef.current = (ms: number) => {
    wakeQuestionUntil.current = Date.now() + ms;
    setWakeQuestion(true);
    setPetState("listening");
    clearTimeout(answerTimerRef.current);
    answerTimerRef.current = setTimeout(() => {
      if (wakeQuestionUntil.current && Date.now() >= wakeQuestionUntil.current) {
        wakeQuestionUntil.current = 0;
        heldExpiredRef.current = true;
        setWakeQuestion(false);
        setMicLevel(0);
        setPetState((s) => (s === "listening" ? "idle" : s));
        // Interrupted, but nothing was asked: pick the tour up where it stopped.
        if (runRef.current?.status === "paused") void runFrom(runRef.current.index);
      }
    }, ms + 200);
  };

  // On-device voice: start the one-time model download as soon as the visitor opens the panel or
  // hovers the pup, so it is usually ready by the time they finish their first sentence.
  useEffect(() => {
    if (voiceKnown && sttEngine === "local" && panelOpen) preloadWhisper();
  }, [panelOpen, sttEngine, voiceKnown]);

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
      voice: { sttSupported, listening: listening || wakeQuestion, interim, handsFree, muted, micError, engine: sttEngine, model, wake, wakeWaitingForClick: wake && !micReady, wakeLive },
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
      guide: { highlight, explain, fill, confirmOffer, completeStep, back, repeat, restart, cancel, dismiss, retry },
      registerField,
      notifyFieldChange,
      setPageContext,
    }),
    [page, petState, target, bubble, bubbleCards, messages, run, view, closeView, openView, panelOpen, engine, sttSupported, listening, interim, handsFree, muted, micError, sttEngine, model, wake, micReady, wakeLive, wakeQuestion, setWake, toggleMic, setMuted, handleUtterance, uploadPdf, startWorkflow, speak, stopSpeaking, highlight, explain, fill, confirmOffer, completeStep, back, repeat, restart, cancel, dismiss, retry, registerField, notifyFieldChange, setPageContext],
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
