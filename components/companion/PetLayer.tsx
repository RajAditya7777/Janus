"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, Compass, Mic, Play, Sparkles, X } from "lucide-react";
import { homePosition, placePet, type Placement, type Rect } from "@/lib/companion/positioning";
import { useMicLevel } from "@/lib/companion/mic-level";
import { IDLE_TRICKS, PET_REACT_EVENT, REACTIONS, respondTo, type PageEvent, type Reaction } from "@/lib/companion/page-reactions";
import { PET_NAME } from "@/lib/companion/registry";
import { spokenChars } from "@/lib/companion/speech-clock";
import { useCompanion } from "./CompanionProvider";
import type { PetPose } from "./Pet3D";
import { DataCard } from "./Cards";

// three.js is ~300 KB: load the 3D pup after the page, so the landing page stays fast.
const Pet3D = dynamic(() => import("./Pet3D").then((m) => m.Pet3D), { ssr: false });

const PET = { width: 168, height: 168 };
const SLEEP_AFTER_MS = 20_000;
const WALK_PX_PER_SEC = 560;
const INTRO_KEY = "janus.pet.intro";
const WAKE_LINES = ["Huh? I'm awake!", "Oh! Hi again!", "Was I snoring?", "*yawn* I'm up!"];
const DOCK_WIDTH = 380;

/**
 * The pup, spotlight and speech bubble in a fixed overlay above the site. The overlay is
 * pointer-events:none except on the pup and its bubbles, so it never blocks the page.
 * It wanders on its own: scrolling sets it off to a random spot (sometimes trotting, sometimes
 * sprinting), and when left alone it ambles about, sniffs, sits or lies down. No two trips repeat.
 */
export function PetLayer() {
  const { page, petState, target, bubble, bubbleCards, panelOpen, setPanelOpen, run, view, voice, startJourney, guide, toggleMic } = useCompanion();
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  /** When the target sits inside a dialog (the demo form), the pup stands beside the dialog, not over other fields. */
  const [dialogRect, setDialogRect] = useState<Rect | null>(null);
  const [hover, setHover] = useState(false);
  const micLevel = useMicLevel();
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const lastReaction = useRef<Reaction | null>(null);
  const [gaze, setGaze] = useState<number | null>(null);
  const [sleeping, setSleeping] = useState(false);
  const lastActivity = useRef(0);
  const reduceMotion = !!useReducedMotion();
  const [visit, setVisit] = useState<Rect | null>(null);
  const [quip, setQuip] = useState<string | null>(null);
  const [heading, setHeading] = useState<1 | -1>(-1);
  const [travelling, setTravelling] = useState(false);
  const [arrived, setArrived] = useState<boolean | null>(null);
  const [intro, setIntro] = useState(false);
  const landed = useRef(false);
  /** The answer stays readable for a while after the pup stops talking. */
  const [linger, setLinger] = useState(false);
  const prevState = useRef(petState);
  useEffect(() => {
    const was = prevState.current;
    prevState.current = petState;
    if (was === "speaking" && petState === "idle" && bubble) {
      setLinger(true);
      const t = setTimeout(() => setLinger(false), Math.min(14_000, 5_000 + (bubble.length + bubbleCards.length * 200) * 25));
      return () => clearTimeout(t);
    }
    if (petState === "thinking" || petState === "listening") setLinger(false);
  }, [petState, bubble, bubbleCards.length]);
  /** Scroll position as 0..1 of the page, and whether the visitor is scrolling right now. */
  const [scroll, setScroll] = useState({ progress: 0, y: 0 });
  /** Where the pup has wandered to (null = its home corner), how fast it goes, and how it rests on arrival. */
  const [wander, setWander] = useState<{ x: number; dy: number; speed: number } | null>(null);
  const [rest, setRest] = useState<"stand" | "sit" | "lie">("stand");
  const wanderRef = useRef({ lastMove: 0, speed: 420 });

  const live = useRef({ busy: false, sleeping: false, hover: false, panelOpen: false });
  live.current = { busy: petState !== "idle" || !!target || !!run || !!view, sleeping, hover, panelOpen };

  // ── First visit: the pup drops in, waves and offers to show Janus ──
  useEffect(() => {
    lastActivity.current = Date.now();
    let seen = false;
    try {
      seen = sessionStorage.getItem(INTRO_KEY) === "1";
    } catch {
      /* private mode: show the intro */
    }
    if (seen) return void setArrived(true);
    setArrived(false);
    const t1 = setTimeout(() => setArrived(true), 1_200);
    // Arrives, sits and waves hello with a raised paw, once the 3D pup is actually on screen
    // (three.js loads after the page, so a fixed timer could fire before it exists).
    const timers: ReturnType<typeof setTimeout>[] = [t1];
    const started = Date.now();
    const waitForPup = () => {
      const ready = document.querySelector('[data-testid="companion-pet"] canvas');
      if (!ready && Date.now() - started < 10_000) return void timers.push(setTimeout(waitForPup, 120));
      timers.push(setTimeout(() => setReaction("hi"), 700));
      timers.push(setTimeout(() => setIntro(true), 1_200));
      timers.push(setTimeout(() => setReaction((r) => (r === "hi" ? null : r)), 3_000));
    };
    timers.push(setTimeout(waitForPup, 1_300));
    return () => timers.forEach(clearTimeout);
  }, []);
  const dismissIntro = () => {
    setIntro(false);
    try {
      sessionStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    if (panelOpen || run || view) dismissIntro();
  }, [panelOpen, run, view]);

  // Track the target's rect through scroll, resize and layout shifts.
  useEffect(() => {
    let raf: number | null = null;
    const measure = () => {
      raf = null;
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      if (!target) return setTargetRect(null);
      const node = document.querySelector<HTMLElement>(`[data-companion="${target}"]`);
      if (!node) return setTargetRect(null);
      const r = node.getBoundingClientRect();
      const dlg = node.closest<HTMLElement>(".cal-modal-frame, .cal-dropdown")?.getBoundingClientRect();
      setDialogRect((prev) => (!dlg ? null : prev && prev.x === dlg.x && prev.y === dlg.y && prev.width === dlg.width && prev.height === dlg.height ? prev : { x: dlg.x, y: dlg.y, width: dlg.width, height: dlg.height }));
      setTargetRect((prev) =>
        prev && Math.abs(prev.x - r.x) < 0.5 && Math.abs(prev.y - r.y) < 0.5 && prev.width === r.width && prev.height === r.height ? prev : { x: r.x, y: r.y, width: r.width, height: r.height },
      );
    };
    const schedule = () => {
      if (raf == null) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    const poll = setInterval(schedule, 400);
    return () => {
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      clearInterval(poll);
      if (raf != null) cancelAnimationFrame(raf);
    };
  }, [target]);

  // ── Waking up is a moment: a startled jump, wide eyes and a line ──
  const wakeUp = () => {
    lastActivity.current = Date.now();
    if (!live.current.sleeping) return;
    setSleeping(false);
    setQuip(WAKE_LINES[Math.floor(Math.random() * WAKE_LINES.length)]!);
    setTimeout(() => setReaction("shake"), 700);
    setTimeout(() => {
      setReaction((r) => (r === "shake" ? null : r));
      setQuip(null);
    }, 2_400);
  };

  // ── Scrolling: the pup runs side to side, and wakes up ──
  useEffect(() => {
    let stop: ReturnType<typeof setTimeout> | undefined;
    let raf: number | null = null;
    const read = () => {
      raf = null;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      setScroll({ progress: Math.min(1, Math.max(0, window.scrollY / max)), y: window.scrollY });
    };
    let scrollingSince = 0;
    const onScroll = () => {
      wakeUp();
      const now = Date.now();
      // A new burst of scrolling (or a long one) may send the pup off somewhere: not always, and never the same way.
      const fresh = !scrollingSince;
      if (fresh) scrollingSince = now;
      if ((fresh && Math.random() < 0.75) || (now - scrollingSince > 1_800 && Math.random() < 0.02)) roamRef.current("scroll");
      clearTimeout(stop);
      stop = setTimeout(() => (scrollingSince = 0), 300);
      if (raf == null) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", wakeUp);
    const sleepTimer = setInterval(() => {
      const l = live.current;
      if (!l.busy && !l.panelOpen && !l.hover && Date.now() - lastActivity.current > SLEEP_AFTER_MS) setSleeping(true);
    }, 1_500);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", wakeUp);
      clearInterval(sleepTimer);
      clearTimeout(stop);
      if (raf != null) cancelAnimationFrame(raf);
    };
     
  }, []);
  useEffect(() => {
    if (petState !== "idle" || target) {
      lastActivity.current = Date.now();
      setSleeping(false);
    }
  }, [petState, target]);

  // ── Idle tricks: every so often the pup flips, chases its tail, stretches… ──
  useEffect(() => {
    if (reduceMotion) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(
        () => {
          const l = live.current;
          if (!l.busy && !l.sleeping && !l.hover) {
            const roll = Math.random();
            if (roll < 0.5) roamRef.current("idle");
            else if (roll < 0.82) {
              const choices = IDLE_TRICKS.filter((r) => r !== lastReaction.current);
              const trick = choices[Math.floor(Math.random() * choices.length)]!;
              lastReaction.current = trick;
              setReaction(trick);
              setTimeout(() => setReaction((r) => (r === trick ? null : r)), 2_000);
            } else setRest((r) => (r === "stand" ? (Math.random() < 0.6 ? "sit" : "lie") : "stand"));
          }
          next();
        },
        5_000 + Math.random() * 9_000,
      );
    };
    next();
    return () => clearTimeout(timer);
  }, [reduceMotion]);

  // ── Roaming: pick a random spot, a random pace, and a random way to settle ──
  const roamRef = useRef<(why: "scroll" | "idle") => void>(() => {});
  roamRef.current = (why) => {
    const l = live.current;
    if (l.busy || l.panelOpen || reduceMotion || window.scrollY < 260) return;
    const now = Date.now();
    if (now - wanderRef.current.lastMove < 900) return;
    const vw = window.innerWidth;
    const minX = 8;
    const maxX = Math.max(minX, vw - PET.width - 8);
    const cur = petCenter.current.x - PET.width / 2;
    // Mostly a real trip across the screen, sometimes just a few curious steps.
    const short = Math.random() < 0.22;
    let x = cur;
    for (let i = 0; i < 8; i++) {
      x = short ? cur + (Math.random() < 0.5 ? -1 : 1) * (70 + Math.random() * 110) : minX + Math.random() * (maxX - minX);
      x = Math.max(minX, Math.min(maxX, x));
      if (Math.abs(x - cur) > (short ? 50 : Math.min(240, (maxX - minX) * 0.3))) break;
    }
    const run = why === "scroll" ? Math.random() < 0.6 : Math.random() < 0.25;
    const speed = run ? 600 + Math.random() * 220 : short ? 150 + Math.random() * 80 : 240 + Math.random() * 140;
    wanderRef.current = { lastMove: now, speed };
    setRest("stand");
    setWander({ x, dy: Math.round(Math.random() * 18), speed });
  };

  // Eyes follow the cursor while idle.
  const petCenter = useRef({ x: 0, y: 0 });
  useEffect(() => {
    let frame: number | null = null;
    let last: MouseEvent | null = null;
    const onMove = (e: MouseEvent) => {
      last = e;
      if (frame != null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (!last) return;
        const dx = last.clientX - petCenter.current.x;
        const dy = last.clientY - petCenter.current.y;
        setGaze(Math.hypot(dx, dy) < 800 ? (Math.atan2(dy, dx) * 180) / Math.PI : null);
        wakeUp();
      });
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (frame != null) cancelAnimationFrame(frame);
    };
     
  }, []);

  // ── Reacting to the page ──
  useEffect(() => {
    let settle: ReturnType<typeof setTimeout> | undefined;
    const show = (r: { reaction: Reaction; quip?: string }, rect: Rect | null, ms: number) => {
      lastActivity.current = Date.now();
      setSleeping(false);
      setReaction(r.reaction);
      setQuip(r.quip ?? null);
      setVisit(rect);
      clearTimeout(settle);
      settle = setTimeout(() => {
        setReaction(null);
        setQuip(null);
        setVisit(null);
      }, ms);
    };
    const onClick = (ev: Event) => {
      if (live.current.busy) return;
      const el = (ev.target as Element | null)?.closest?.<HTMLElement>("[data-companion]");
      const id = el?.dataset.companion;
      if (!el || !id) return;
      const r = respondTo({ id, kind: "click" } satisfies PageEvent);
      if (!r) return;
      const b = el.getBoundingClientRect();
      show(r, r.visit ? { x: b.x, y: b.y, width: b.width, height: b.height } : null, 2_600);
    };
    const onOutcome = (ev: Event) => show((ev as CustomEvent<{ reaction: Reaction; quip?: string }>).detail, null, 3_600);
    document.addEventListener("click", onClick, true);
    window.addEventListener(PET_REACT_EVENT, onOutcome);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(PET_REACT_EVENT, onOutcome);
      clearTimeout(settle);
    };
  }, []);

  useEffect(() => {
    if (target || run) {
      setVisit(null);
      setQuip(null);
    }
  }, [target, run]);

  /** A different trick every hover. */
  const react = () => {
    if (petState !== "idle") return;
    wakeUp();
    const choices = REACTIONS.filter((r) => r !== lastReaction.current && r !== "yawn" && r !== "stretch" && r !== "flip");
    const next = choices[Math.floor(Math.random() * choices.length)]!;
    lastReaction.current = next;
    setReaction(next);
    setTimeout(() => setReaction((r) => (r === next ? null : r)), 1_800);
  };

  // ── Placement ──
  const avoid: Rect[] = [];
  if (panelOpen && !run) avoid.push({ x: viewport.width - DOCK_WIDTH - 20, y: viewport.height - 640, width: DOCK_WIDTH + 20, height: 640 });
  if (run) avoid.push({ x: viewport.width / 2 - 230, y: viewport.height - 96, width: 460, height: 96 });

  const guidePlacement: Placement | null = targetRect ? (dialogRect ? besideDialog(targetRect, dialogRect, viewport) : placePet({ target: targetRect, viewport, pet: PET, avoid, gap: 10 })) : null;
  const placement = guidePlacement ?? (visit ? placePet({ target: visit, viewport, pet: PET, avoid }) : null);
  const base = homePosition(viewport, PET);
  const floorY = viewport.height - PET.height - 8;
  const atTop = scroll.y < 260;
  // At the top of the home page it sits above the hero's "Speak with our team" card; on other pages'
  // heroes the bottom-left corner is the free spot (the right side holds cards and buttons).
  const home = atTop ? (page === "home" ? { x: base.x, y: viewport.width > 809 ? floorY - 112 : floorY } : { x: 12, y: floorY }) : wander ? { x: Math.min(wander.x, viewport.width - PET.width - 8), y: floorY - wander.dy } : { x: base.x, y: floorY };
  const parked = panelOpen && !placement ? { x: Math.max(8, viewport.width - DOCK_WIDTH - PET.width - 10), y: floorY } : null;
  const presenting = view && !placement ? { x: 8, y: floorY } : null;
  const pos = placement ?? presenting ?? parked ?? home;

  const prevPos = useRef(pos);
  const [hop, setHop] = useState<{ id: number; h: number; secs: number } | null>(null);
  const travelTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dist = Math.hypot(pos.x - prevPos.current.x, pos.y - prevPos.current.y);
  const pace = !placement && !panelOpen && !view && wander && !atTop ? wanderRef.current.speed : WALK_PX_PER_SEC;
  const walkSecs = Math.min(4.5, Math.max(0.45, dist / pace));
  const walkTransition = useRef<object>({ type: "tween", duration: 0.3, ease: "easeOut" });
  if (dist >= 40) walkTransition.current = { type: "tween", duration: walkSecs, ease: [0.45, 0, 0.3, 1], delay: 0.1 };
  else if (dist > 0) walkTransition.current = { type: "tween", duration: 0.35, ease: "linear" };
  useEffect(() => {
    const dx = pos.x - prevPos.current.x;
    const dy = pos.y - prevPos.current.y;
    const d = Math.hypot(dx, dy);
    prevPos.current = { x: pos.x, y: pos.y };
    if (Math.abs(dx) > 1.5) setHeading(dx < 0 ? -1 : 1);
    if (d < 40) return;
    const secs = Math.min(4.5, Math.max(0.45, d / pace));
    setHop(Math.abs(dy) > 60 ? { id: Date.now(), h: Math.min(110, 40 + d * 0.07), secs } : null);
    setTravelling(true);
    clearTimeout(travelTimer.current);
    travelTimer.current = setTimeout(() => {
      setTravelling(false);
      // Arriving somewhere new: sometimes sniff the ground, sometimes sit or flop down.
      const r = Math.random();
      if (r < 0.28) {
        setReaction("sniff");
        setTimeout(() => setReaction((x) => (x === "sniff" ? null : x)), 2_200);
      } else if (r < 0.48) setRest("sit");
      else if (r < 0.56) setRest("lie");
      else if (r < 0.7) {
        setReaction("look");
        setTimeout(() => setReaction((x) => (x === "look" ? null : x)), 2_400);
      }
    }, (secs + 0.1) * 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos.x, pos.y]);

  const shownState: PetPose =
    travelling && (petState === "idle" || petState === "moving")
      ? pace > 520
        ? "running"
        : "moving"
      : hover && petState === "idle" && !placement && !reaction
        ? "hover"
        : petState;
  petCenter.current = { x: pos.x + PET.width / 2, y: pos.y + PET.height / 2 };

  // ── Bubble placement ──
  // In a full-screen view (the demo game) the caption is a narrow strip beside the pup, so it never covers the game.
  const bubbleWidth = Math.min(view && !run ? 240 : bubbleCards.length ? 360 : 320, viewport.width - 32);
  const beside = !!guidePlacement && (guidePlacement.side === "above" || guidePlacement.side === "below");
  const roomRight = viewport.width - (pos.x + PET.width);
  const besideX = roomRight >= bubbleWidth + 24 ? pos.x + PET.width + 4 : pos.x - bubbleWidth - 4;
  const bubbleAbove = !beside && pos.y > 200;
  const bubbleX = beside ? Math.max(16, Math.min(besideX, viewport.width - bubbleWidth - 16)) : Math.max(16, Math.min(pos.x + PET.width / 2 - bubbleWidth / 2, viewport.width - bubbleWidth - 16));
  const bubbleTop = beside ? pos.y + PET.height / 2 : bubbleAbove ? pos.y + 14 : pos.y + PET.height - 4;
  const bubbleShift = beside ? "-50%" : bubbleAbove ? "-100%" : "0%";
  // The voice dock shows its own caption; the bubble is for when the pup is out on the page.
  const showBubble = !!bubble && !intro && !panelOpen && (!!guidePlacement || !!run || petState !== "idle" || linger);
  const thinking = petState === "thinking" && !bubble && !panelOpen && !intro;
  const offer = run?.status === "waiting_input" ? run.offer : undefined;

  if (arrived === null) return null;

  const talk = () => {
    dismissIntro();
    setPanelOpen(true);
    if (!voice.listening) toggleMic();
  };

  return (
    <div className="pet-layer" aria-live="polite" data-capture-skip>
      {/* Spotlight */}
      <AnimatePresence>
        {targetRect && (
          <motion.div
            key="spot"
            className="pet-spot"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, left: targetRect.x - 8, top: targetRect.y - 8, width: targetRect.width + 16, height: targetRect.height + 16 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 240, damping: 30 }}
          >
            <motion.div className="pet-spot-ring" animate={{ opacity: [0.95, 0.45, 0.95] }} transition={{ duration: 1.8, repeat: Infinity }} />
            {guidePlacement && <PointerArrow placement={guidePlacement} rect={targetRect} />}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Speech bubble (also the live caption for TTS) */}
      <AnimatePresence>
        {showBubble && (
          <motion.div
            key="bubble"
            role="status"
            className={`pet-bubble ${view && !run ? "compact" : ""}`}
            style={{ width: bubbleWidth }}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1, left: bubbleX, top: bubbleTop, y: bubbleShift }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
          >
            <BubbleText text={bubble!} />
            {!run && bubbleCards.map((c, i) => <DataCard key={i} card={c} light />)}
            {offer && (
              <button type="button" className="pet-offer" onClick={guide.confirmOffer}>
                <Sparkles size={13} /> Yes, fill in “{offer}”
              </button>
            )}
            {run?.status === "waiting_input" && !offer && (
              <p className="pet-say-hint">
                <Mic size={12} /> Type it in, or just say it
              </p>
            )}
            {!(view && !run) && (
              <div className="pet-bubble-controls">
                <button type="button" onClick={guide.back} disabled={!run || run.index === 0 || run.status === "done"}>
                  <ChevronLeft size={13} /> Back
                </button>
                <button type="button" className="primary" onClick={run && run.status !== "done" ? guide.completeStep : guide.cancel}>
                  {run && run.status !== "done" ? "Next" : "Got it"} <ChevronRight size={13} />
                </button>
                <button type="button" className="close" aria-label="Close guide" onClick={guide.cancel}>
                  <X size={15} />
                </button>
              </div>
            )}
            {run && run.workflow.steps.length > 1 && (
              <div className="pet-progress" aria-hidden>
                <i style={{ width: `${((run.index + 1) / run.workflow.steps.length) * 100}%` }} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Thinking dots while the answer is on its way */}
      <AnimatePresence>
        {thinking && (
          <motion.div
            key="thinking"
            className="pet-thinking"
            initial={{ opacity: 0, scale: 0.8, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0, left: pos.x + PET.width / 2, top: pos.y + 18 }}
            exit={{ opacity: 0, scale: 0.8 }}
          >
            {voice.engine === "local" && voice.model.state === "loading" ? (
              <span className="pet-thinking-label">Getting my ears ready… {Math.round(voice.model.progress * 100)}%</span>
            ) : (
              <>
                <i />
                <i />
                <i />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* First-visit greeting */}
      <AnimatePresence>
        {intro && !panelOpen && (
          <motion.div
            key="intro"
            className="pet-intro"
            style={{ left: Math.max(16, Math.min(pos.x + PET.width - 350, viewport.width - 350)), top: pos.y + 6 }}
            initial={{ opacity: 0, y: 14, scale: 0.92 }}
            animate={{ opacity: 1, y: "-100%", scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 280, damping: 24 }}
          >
            <button type="button" className="pet-intro-x" aria-label="Dismiss" onClick={dismissIntro}>
              <X size={14} />
            </button>
            <p className="pet-intro-eyebrow">
              <span className="dot" /> {PET_NAME} · your Janus guide
            </p>
            <p className="pet-intro-title">Woof! I&apos;m {PET_NAME}.</p>
            <p className="pet-intro-body">I&apos;ll show you how Janus turns a freight order into cash in the bank. Tap a button, or just talk to me.</p>
            <div className="pet-intro-actions">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  dismissIntro();
                  startJourney("how_it_works");
                }}
              >
                <Play size={13} fill="currentColor" /> How Janus works
              </button>
              <button
                type="button"
                onClick={() => {
                  dismissIntro();
                  startJourney("janus_tour");
                }}
              >
                <Compass size={14} /> Website tour
              </button>
              <button type="button" onClick={talk}>
                <Mic size={14} /> Talk to me
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quip */}
      <AnimatePresence>
        {quip && !showBubble && !intro && (
          <motion.div
            key={quip}
            className="pet-quip"
            initial={{ opacity: 0, y: 8, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1, left: Math.max(70, Math.min(pos.x + PET.width / 2, viewport.width - 70)), top: pos.y + 24 }}
            exit={{ opacity: 0, y: -6, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            style={{ x: "-50%", translateY: "-100%" }}
          >
            {quip}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hover hint */}
      <AnimatePresence>
        {hover && !placement && !panelOpen && petState === "idle" && !intro && !view && (
          <motion.div className="pet-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ left: pos.x + PET.width / 2, top: pos.y + 6 }}>
            <Mic size={12} /> {voice.wake ? `Say “Okay ${PET_NAME}”` : sleeping ? "Shh… tap to wake me" : `Tap to talk to ${PET_NAME}`}
          </motion.div>
        )}
      </AnimatePresence>

      {/* The pup */}
      {arrived && (
        <motion.button
          type="button"
          data-testid="companion-pet"
          aria-label={panelOpen ? `Close ${PET_NAME}` : `Talk to ${PET_NAME}`}
          className="pet-button"
          style={{ width: PET.width, height: PET.height }}
          initial={{ left: pos.x, top: reduceMotion ? pos.y : -260 }}
          animate={{ left: pos.x, top: pos.y }}
          transition={landed.current ? walkTransition.current : { top: { type: "spring", stiffness: 190, damping: 11, mass: 1.1 }, left: { duration: 0 } }}
          onAnimationComplete={() => (landed.current = true)}
          onMouseEnter={() => {
            setHover(true);
            if (voice.engine === "local") void import("@/lib/companion/whisper-local").then((m) => m.preloadWhisper());
            react();
          }}
          onMouseLeave={() => setHover(false)}
          onClick={() => {
            dismissIntro();
            if (sleeping) return wakeUp();
            if (panelOpen) setPanelOpen(false);
            else talk();
          }}
        >
          <motion.div
            key={hop?.id ?? "ground"}
            animate={hop && !reduceMotion ? { y: [0, -hop.h, 0] } : { y: 0 }}
            transition={hop ? { duration: hop.secs, delay: 0.1, times: [0, 0.5, 1], ease: ["easeOut", "easeIn"] } : { duration: 0 }}
          >
            <Pet3D
              state={shownState}
              lookAngle={guidePlacement?.angle ?? null}
              gazeAngle={petState === "idle" ? gaze : null}
              heading={heading}
              reaction={reaction}
              sleeping={sleeping}
              rest={petState === "idle" && !travelling && !placement && !hover ? rest : "stand"}
              voiceLevel={voice.listening ? micLevel : 0}
              size={PET.width}
              reduceMotion={reduceMotion}
            />
          </motion.div>
          {voice.listening && (
            <span className="pet-listening">
              <i />
              <i />
              <i /> Listening
            </span>
          )}
        </motion.button>
      )}
    </div>
  );
}

/** Stand just outside the dialog, level with the field, on the side with more room. */
function besideDialog(target: Rect, dialog: Rect, viewport: { width: number; height: number }): Placement {
  const right = viewport.width - (dialog.x + dialog.width) >= PET.width + 8;
  const left = dialog.x >= PET.width + 8;
  if (!right && !left) return placePet({ target, viewport, pet: PET, gap: 10 });
  const side = right ? "right" : "left";
  const x = right ? dialog.x + dialog.width + 6 : dialog.x - PET.width - 6;
  const y = Math.max(8, Math.min(target.y + target.height / 2 - PET.height / 2, viewport.height - PET.height - 8));
  const angle = (Math.atan2(target.y + target.height / 2 - (y + PET.height / 2), target.x + target.width / 2 - (x + PET.width / 2)) * 180) / Math.PI;
  return { x, y, side, angle };
}

/** A small bouncing arrow on the spotlight edge facing the pup: "here". */
function PointerArrow({ placement, rect }: { placement: Placement; rect: Rect }) {
  const side = placement.side;
  const style: React.CSSProperties =
    side === "right"
      ? { right: -30, top: rect.height / 2 + 8 - 11 }
      : side === "left"
        ? { left: -30, top: rect.height / 2 + 8 - 11, transform: "scaleX(-1)" }
        : side === "below"
          ? { bottom: -30, left: rect.width / 2 + 8 - 11, transform: "rotate(90deg)" }
          : { top: -30, left: rect.width / 2 + 8 - 11, transform: "rotate(-90deg)" };
  return (
    <span className={`pet-arrow ${side}`} style={style} aria-hidden>
      <ChevronLeft size={22} strokeWidth={3} />
    </span>
  );
}

/**
 * Words light up as the voice reaches them: the speech clock says how far the audio has got, and a
 * requestAnimationFrame loop sets each word's opacity directly (no React re-render per frame).
 * The whole sentence is in the DOM from the start, so screen readers get it at once.
 */
function BubbleText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const words = text.split(/(\s+)/);
  useEffect(() => {
    const spans = Array.from(ref.current?.querySelectorAll<HTMLSpanElement>("span[data-at]") ?? []);
    let raf = 0;
    const tick = () => {
      const reached = spokenChars(text);
      for (const s of spans) {
        const at = Number(s.dataset.at);
        s.style.opacity = at < reached ? "1" : "0.18";
      }
      if (reached < text.length) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [text]);
  let offset = 0;
  return (
    <p className="pet-bubble-text" ref={ref}>
      {words.map((w, k) => {
        const at = offset;
        offset += w.length;
        return w.trim() ? (
          <span key={k} data-at={at} style={{ opacity: 0.18, transition: "opacity 0.18s" }}>
            {w}
          </span>
        ) : (
          w
        );
      })}
    </p>
  );
}
