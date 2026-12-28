"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, Compass, Mic, Play, Sparkles, X } from "lucide-react";
import { DOCK_WIDTH, besideDialog, homePosition, parkedX, placePet, type Placement, type Rect } from "@/lib/companion/positioning";
import { CROUCH_SECS, LAND_SECS, hopInPlace, newBody, stepBody, type Body, type Gait, type Goal } from "@/lib/companion/locomotion";
import { petMotion } from "@/lib/companion/pet-motion";
import { AUDIO_BLOCKED_EVENT } from "@/lib/companion/voice-server";
import { useMicLevel } from "@/lib/companion/mic-level";
import { IDLE_TRICKS, PET_REACT_EVENT, respondTo, type PageEvent, type Reaction } from "@/lib/companion/page-reactions";
import { PET_NAME } from "@/lib/companion/registry";
import { spokenChars } from "@/lib/companion/speech-clock";
import { useCompanion } from "./CompanionProvider";
import type { PetPose } from "./Pet3D";
import { DataCard } from "./Cards";

// three.js is ~300 KB: load the 3D pup after the page, so the landing page stays fast.
/** What the pup does when the cursor comes close. */
const NEAR_REACTIONS: Reaction[] = ["wiggle", "hop", "hearts", "nod", "wiggle"];
/** What it does when the cursor rests on it. */
const HOVER_REACTIONS: { reaction: Reaction; quips: string[] }[] = [
  { reaction: "hearts", quips: ["❤", "Aww ❤", "Love you!"] },
  { reaction: "hi", quips: ["Hi!", "Hello there!", "Hey!"] },
  { reaction: "wiggle", quips: ["Hehe!", "That tickles!"] },
  { reaction: "hop", quips: ["Wheee!", "Yay!"] },
  { reaction: "nod", quips: ["Pet me more!", "Good human!"] },
  { reaction: "wave", quips: ["Hi!", "Woof!"] },
  { reaction: "spin", quips: ["Woof!", "Look at me!"] },
  { reaction: "bow", quips: ["Play with me?", "Let's play!"] },
  { reaction: "hearts", quips: ["❤", "Best day ever!"] },
];

const Pet3D = dynamic(() => import("./Pet3D").then((m) => m.Pet3D), { ssr: false });

const PET = { width: 168, height: 168 };
const HELLO_AGAIN = "Hi again! Need any help?";
/** The 3D pup's paws sit this far above the bottom of its box. */
const PERCH_SINK = 28;
/** Space between its paws and the card it sits on. */
const PERCH_GAP = 6;
const SLEEP_AFTER_MS = 20_000;
const INTRO_KEY = "janus.pet.intro";
const WAKE_LINES = ["Huh? I'm awake!", "Oh! Hi again!", "Was I snoring?", "*yawn* I'm up!"];

/**
 * The pup, spotlight and speech bubble in a fixed overlay above the site. The overlay is
 * pointer-events:none except on the pup and its bubbles, so it never blocks the page.
 * It moves like a real dog (lib/companion/locomotion.ts): it walks in on the ground, speeds up and
 * slows down, turns around before changing direction, and jumps with gravity. Left alone it
 * ambles about, sniffs, sits or lies down; scrolling sometimes sets it off. No two trips repeat.
 */
export function PetLayer() {
  const { page, petState, target, bubble, bubbleCards, panelOpen, setPanelOpen, run, view, voice, startJourney, guide, toggleMic } = useCompanion();
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  /** When the target sits inside a dialog (the demo form), the pup stands beside the dialog, not over other fields. */
  const [dialogRect, setDialogRect] = useState<Rect | null>(null);
  const [hover, setHover] = useState(false);
  /** The browser is holding back Jano's voice until the visitor clicks, taps or presses a key. */
  const [audioBlocked, setAudioBlocked] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setAudioBlocked(!!(e as CustomEvent<{ blocked: boolean }>).detail?.blocked);
    window.addEventListener(AUDIO_BLOCKED_EVENT, on);
    return () => window.removeEventListener(AUDIO_BLOCKED_EVENT, on);
  }, []);
  const [micHint, setMicHint] = useState<"opening" | "live" | null>(null);
  const micAnnounced = useRef(false);
  useEffect(() => {
    if (!voice.wake || voice.wakeWaitingForClick || micAnnounced.current) return;
    if (!voice.wakeLive) return setMicHint("opening");
    micAnnounced.current = true;
    setMicHint("live");
    const t = setTimeout(() => setMicHint(null), 5_000);
    return () => clearTimeout(t);
  }, [voice.wake, voice.wakeWaitingForClick, voice.wakeLive]);
  const micLevel = useMicLevel();
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const lastReaction = useRef<Reaction | null>(null);
  /** Direction to the cursor. A ref, not state: following the mouse must not re-render the page overlay. */
  const gazeRef = useRef<number | null>(null);
  const [sleeping, setSleeping] = useState(false);
  const lastActivity = useRef(0);
  const reduceMotion = !!useReducedMotion();
  const [visit, setVisit] = useState<Rect | null>(null);
  const [quip, setQuip] = useState<string | null>(null);
  const [travelling, setTravelling] = useState(false);
  const [arrived, setArrived] = useState<boolean | null>(null);
  const [intro, setIntro] = useState(false);
  /** False while the pup waits off-screen for its 3D model; then it walks in. */
  const [entering, setEntering] = useState(false);
  const entranceDone = useRef(false);
  const firstVisit = useRef(false);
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
  /** Only "near the top of the page or not" matters, so scrolling doesn't re-render the overlay every frame. */
  const [atTop, setAtTop] = useState(true);
  /** On the home page it sits on top of the hero's "Speak with our team" card. Measured live. */
  const [perch, setPerch] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (page !== "home") return setPerch(null);
    let raf = 0;
    const measure = () => {
      raf = 0;
      if (window.scrollY > 320) return; // only matters near the top; no re-renders further down
      const card = document.querySelector<HTMLElement>('[data-companion="hero-speak-team"]');
      const r = card?.getBoundingClientRect();
      if (!r || r.width < 2) return setPerch(null);
      // Above the right end of the card (over its arrow), paws just above the card's top edge.
      let x = Math.round(Math.max(8, Math.min(window.innerWidth - PET.width - 8, r.right - PET.width - 6)));
      let y = Math.round(Math.max(8, r.top - PET.height + PERCH_SINK - PERCH_GAP));
      // If the hero box sits right above the card (narrower screens), that spot would cover it:
      // sit just beside the card's right end instead, level with it.
      const hero = document.querySelector<HTMLElement>(".hero-box")?.getBoundingClientRect();
      const covers = hero && x < hero.right && x + PET.width > hero.left && y < hero.bottom && y + PET.height - PERCH_SINK > hero.top;
      if (covers && window.innerWidth - r.right >= PET.width + 12) {
        x = Math.round(r.right + 6);
        y = Math.round(r.bottom - PET.height + PERCH_SINK - 4);
      }
      setPerch((p) => (p && p.x === x && p.y === y ? p : { x, y }));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // The card slides in on load and can shift later (fonts, images): keep an eye on it, cheaply
    // (state only changes when it really moved, and nothing happens once scrolled down).
    const settle = setInterval(schedule, 400);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      clearInterval(settle);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [page]);
  /** Where the pup has wandered to (null = its home corner), how fast it goes, and how it rests on arrival. */
  const [wander, setWander] = useState<{ x: number; y: number } | null>(null);
  const [rest, setRest] = useState<"stand" | "sit" | "lie">("stand");
  const wanderRef = useRef<{ lastMove: number; gait: Gait }>({ lastMove: 0, gait: "walk" });

  const live = useRef({ busy: false, sleeping: false, hover: false, panelOpen: false });
  live.current = { busy: petState !== "idle" || !!target || !!run || !!view, sleeping, hover, panelOpen };

  // ── Arrival: once the 3D pup has loaded, it walks in from the edge of the screen ──
  // (three.js loads after the page, so it waits off-screen until the model really exists).
  useEffect(() => {
    lastActivity.current = Date.now();
    try {
      firstVisit.current = sessionStorage.getItem(INTRO_KEY) !== "1";
    } catch {
      firstVisit.current = true;
    }
    setArrived(true);
    const started = Date.now();
    let t: ReturnType<typeof setTimeout>;
    const waitForPup = () => {
      const ready = document.querySelector('[data-testid="companion-pet"] canvas');
      if (!ready && Date.now() - started < 10_000) return void (t = setTimeout(waitForPup, 120));
      t = setTimeout(() => setEntering(true), 300);
    };
    waitForPup();
    return () => clearTimeout(t);
  }, []);
  /** At the end of the walk-in: sits down, raises a paw and says hello. */
  const greet = () => {
    entranceDone.current = true;
    setRest("sit");
    setTimeout(() => {
      setReaction("hi");
      if (firstVisit.current) setTimeout(() => setIntro(true), 650);
      else setQuip(HELLO_AGAIN);
    }, 500);
    setTimeout(() => {
      setReaction((r) => (r === "hi" ? null : r));
      setQuip((q) => (q === HELLO_AGAIN ? null : q));
    }, 3_400);
  };
  const dismissIntro = () => {
    setIntro(false);
    try {
      sessionStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    // Also the moment a conversation starts: the welcome card used to stay up and hide Jano's words.
    if (panelOpen || run || view || (intro && (bubble || petState !== "idle"))) dismissIntro();
  }, [panelOpen, run, view, intro, bubble, petState]);


  // Track the target through scroll, resize and layout shifts. The highlight box is moved directly
  // every frame (no React re-render), so it sticks to the element with no lag; React only hears about
  // the element's position a few times a second, which is all the pup's placement needs.
  const spotRef = useRef<HTMLDivElement | null>(null);
  const measureNow = useRef<() => void>(() => {});
  useEffect(() => {
    let raf: number | null = null;
    let lastSent = 0;
    let trailing: ReturnType<typeof setTimeout> | undefined;
    const changedAt = Date.now();
    let sent: Rect | null = null;
    const send = (r: Rect | null) => {
      lastSent = Date.now();
      sent = r;
      setTargetRect((prev) => (!r ? null : prev && Math.abs(prev.x - r.x) < 0.5 && Math.abs(prev.y - r.y) < 0.5 && prev.width === r.width && prev.height === r.height ? prev : r));
    };
    const measure = () => {
      raf = null;
      setViewport((v) => (v.width === window.innerWidth && v.height === window.innerHeight ? v : { width: window.innerWidth, height: window.innerHeight }));
      if (!target) return send(null);
      const node = document.querySelector<HTMLElement>(`[data-companion="${target}"]`);
      if (!node) return send(null);
      const b = node.getBoundingClientRect();
      const r = { x: b.x, y: b.y, width: b.width, height: b.height };
      const dlg = node.closest<HTMLElement>(".cal-modal-frame, .cal-dropdown")?.getBoundingClientRect();
      setDialogRect((prev) => (!dlg ? null : prev && prev.x === dlg.x && prev.y === dlg.y && prev.width === dlg.width && prev.height === dlg.height ? prev : { x: dlg.x, y: dlg.y, width: dlg.width, height: dlg.height }));

      // The box: the visible part of the element (a section taller than the screen gets a box that
      // fits the screen, not one running off both edges), glided only when it moves to a new element.
      const spot = spotRef.current;
      if (spot) {
        const vh = window.innerHeight;
        const top = Math.max(b.top, 78);
        const bottom = Math.min(b.bottom, vh - 8);
        const box = bottom - top > 30 ? { x: b.x, y: top, w: b.width, h: bottom - top } : { x: b.x, y: b.y, w: b.width, h: b.height };
        const glide = Date.now() - changedAt < 500;
        spot.style.transition = glide ? "left 0.38s cubic-bezier(0.2,0.8,0.2,1), top 0.38s cubic-bezier(0.2,0.8,0.2,1), width 0.38s cubic-bezier(0.2,0.8,0.2,1), height 0.38s cubic-bezier(0.2,0.8,0.2,1)" : "none";
        spot.style.left = `${(box.x - 8).toFixed(1)}px`;
        spot.style.top = `${(box.y - 8).toFixed(1)}px`;
        spot.style.width = `${(box.w + 16).toFixed(1)}px`;
        spot.style.height = `${(box.h + 16).toFixed(1)}px`;
      }

      // React (the pup's placement): straight away for a new element or a real jump, otherwise at
      // most every 150 ms, with a final exact update once things stop moving.
      const far = !sent || Math.abs(sent.x - r.x) > 40 || Math.abs(sent.y - r.y) > 40 || Math.abs(sent.width - r.width) > 20 || Math.abs(sent.height - r.height) > 20;
      clearTimeout(trailing);
      if (far || Date.now() - lastSent > 150) send(r);
      else trailing = setTimeout(() => send(r), 160);
    };
    const schedule = () => {
      if (raf == null) raf = requestAnimationFrame(measure);
    };
    measureNow.current = measure;
    measure();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    // Layout can shift without a scroll (images, fades): keep an eye on it.
    const poll = setInterval(schedule, 200);
    return () => {
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      clearInterval(poll);
      clearTimeout(trailing);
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
      setAtTop(window.scrollY < 260);
    };
    let scrolling = false;
    const onScroll = () => {
      wakeUp();
      // When the visitor starts scrolling the pup often wanders off somewhere new, like a dog
      // following along; but it finishes one trip before it starts another.
      if (!scrolling && Math.random() < 0.6) roamRef.current("scroll");
      scrolling = true;
      clearTimeout(stop);
      stop = setTimeout(() => (scrolling = false), 250);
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
  const roamRef = useRef<(why: "scroll" | "idle") => boolean>(() => false);
  roamRef.current = (why) => {
    const l = live.current;
    if (l.busy || l.panelOpen || reduceMotion || window.scrollY < 260 || !entranceDone.current || !petMotion.atGoal) return false;
    const now = Date.now();
    if (now - wanderRef.current.lastMove < 2_500) return false;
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
    // Mostly a walk; sometimes a trot; a gallop only now and then, when the visitor scrolls.
    const r = Math.random();
    const gait: Gait = short ? "walk" : why === "scroll" ? (r < 0.5 ? "walk" : r < 0.9 ? "trot" : "gallop") : r < 0.75 ? "walk" : "trot";
    wanderRef.current = { lastMove: now, gait };
    setRest("stand");
    // Anywhere on the page: below the menu bar, down to the bottom edge. Short trips stay nearby.
    const vh = window.innerHeight;
    const top = 110;
    const bottom = vh - PET.height - 4;
    const curY = petCenter.current.y - PET.height / 2;
    const y = short
      ? Math.max(top, Math.min(bottom, curY + (Math.random() - 0.5) * 160))
      : Math.random() < 0.4
        ? bottom - Math.random() * 60
        : top + Math.random() * (bottom - top);
    setWander({ x, y: Math.round(y) });
    return true;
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
        const dist = Math.hypot(dx, dy);
        // Anywhere on screen: the pup follows the cursor with its eyes, head and a little of its body.
        gazeRef.current = (Math.atan2(dy, dx) * 180) / Math.PI;
        clearTimeout(lose);
        lose = setTimeout(() => (gazeRef.current = null), 6_000);
        wakeUp();
        // The cursor comes close: now and then the pup gets excited about it.
        const l = live.current;
        const now = Date.now();
        if (dist < 230 && far && !l.busy && !l.sleeping && !l.hover && now - lastExcited > 7_000 && Math.random() < 0.7) {
          lastExcited = now;
          const happy = NEAR_REACTIONS[Math.floor(Math.random() * NEAR_REACTIONS.length)]!;
          setReaction(happy);
          setTimeout(() => setReaction((r) => (r === happy ? null : r)), 1_800);
        }
        far = dist > 330 ? true : dist < 230 ? false : far;
      });
    };
    let lose: ReturnType<typeof setTimeout> | undefined;
    let far = true;
    let lastExcited = 0;
    const onLeave = () => (gazeRef.current = null);
    window.addEventListener("mousemove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      window.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      clearTimeout(lose);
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

  /** Being pointed at makes the pup happy: love, a paw-raise hi, a wiggle… a different one each time. */
  const react = () => {
    if (live.current.busy) return;
    wakeUp();
    const choices = HOVER_REACTIONS.filter((r) => r.reaction !== lastReaction.current);
    const next = choices[Math.floor(Math.random() * choices.length)]!;
    lastReaction.current = next.reaction;
    setReaction(next.reaction);
    if (Math.random() < 0.65) setQuip(next.quips[Math.floor(Math.random() * next.quips.length)]!);
    setTimeout(() => {
      setReaction((r) => (r === next.reaction ? null : r));
      setQuip((q) => (q && next.quips.includes(q) ? null : q));
    }, 1_900);
  };
  // While the cursor rests on the pup, it keeps showing it likes the attention.
  useEffect(() => {
    if (!hover) return;
    const t = setInterval(() => react(), 2_300 + Math.random() * 1_200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover]);

  // ── Placement: it walks right up to whatever it is showing, anywhere on the page ──
  const avoid: Rect[] = [];
  if (panelOpen && !run) avoid.push({ x: viewport.width - DOCK_WIDTH - 20, y: viewport.height - 640, width: DOCK_WIDTH + 20, height: 640 });
  if (run) avoid.push({ x: viewport.width / 2 - 230, y: viewport.height - 96, width: 460, height: 96 });

  const floorY = viewport.height - PET.height - 4;
  const guidePlacement: Placement | null = targetRect ? (dialogRect ? besideDialog(targetRect, dialogRect, viewport, PET) : placePet({ target: targetRect, viewport, pet: PET, avoid, gap: 10 })) : null;
  const placement = guidePlacement ?? (visit ? placePet({ target: visit, viewport, pet: PET, avoid }) : null);
  const base = homePosition(viewport, PET);
  // At the top of a page it rests in a free corner: bottom-right on the home page, bottom-left on the
  // other pages (their right side holds cards and buttons).
  const onPerch = atTop && page === "home" && !!perch;
  const home = atTop ? (onPerch ? perch! : { x: page === "home" ? base.x : 12, y: floorY }) : wander ? { x: Math.min(wander.x, viewport.width - PET.width - 8), y: Math.min(wander.y, floorY) } : { x: base.x, y: floorY };
  const parked = panelOpen && !placement ? { x: parkedX(viewport.width, PET.width), y: floorY } : null;
  const presenting = view && !placement ? { x: 8, y: floorY } : null;
  // Before it walks in, it waits just past the edge of the screen nearest its spot.
  const offstage = { x: base.x + PET.width / 2 > viewport.width / 2 ? viewport.width + 30 : -PET.width - 30, y: floorY };
  const pos = !entering ? offstage : (placement ?? presenting ?? parked ?? home);

  // How it gets there: chosen once per trip, by purpose and distance, like a dog would.
  const bodyRef = useRef<Body | null>(null);
  const goalRef = useRef<Goal>({ x: pos.x, y: pos.y, gait: "walk" });
  const goalKey = `${Math.round(pos.x)},${Math.round(pos.y)}`;
  const tripRef = useRef({ key: "", gait: "walk" as Gait });
  // Asked to do something while still walking in: it gets on with that and skips the hello.
  if (entering && !entranceDone.current && (placement || parked || run)) entranceDone.current = true;
  if (tripRef.current.key !== goalKey) {
    const d = Math.hypot(pos.x - (bodyRef.current?.x ?? pos.x), pos.y - (bodyRef.current?.y ?? pos.y));
    const gait: Gait = !entranceDone.current
      ? "walk"
      : placement || parked
        ? d > 520
          ? "gallop"
          : d > 160
            ? "trot"
            : "walk"
        : wander && !atTop
          ? wanderRef.current.gait
          : d > 320
            ? "trot"
            : "walk";
    tripRef.current = { key: goalKey, gait };
    petMotion.goalVersion++;
    petMotion.atGoal = false;
  }
  goalRef.current = { x: pos.x, y: pos.y, gait: tripRef.current.gait };
  /** Sitting on the card: when the card moves (the page scrolls), it moves with it instead of walking. */
  const stickRef = useRef(false);
  stickRef.current = entering && onPerch && pos === home;

  const enteringRef = useRef(entering);
  enteringRef.current = entering;
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;
  /** What it does on arriving somewhere. */
  const arriveRef = useRef<() => void>(() => {});
  arriveRef.current = () => {
    if (!entranceDone.current) return void (entering && greet());
    if (live.current.busy || placement || parked) return;
    // Arriving somewhere new: sometimes sniff the ground, sometimes sit or flop down, or look around.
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
  };

  // ── The physics loop: moves the pup every frame without re-rendering React ──
  const petRef = useRef<HTMLButtonElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let wasMoving = false;
    let lastGoal = { x: goalRef.current.x, y: goalRef.current.y };
    const hopWaiters: (() => void)[] = [];
    petMotion.hop = (h) =>
      new Promise<void>((resolve) => {
        const b = bodyRef.current;
        if (!b || reduceRef.current) return resolve();
        hopInPlace(b, h);
        hopWaiters.push(resolve);
      });
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = goalRef.current;
      let b = bodyRef.current;
      if (!b) b = bodyRef.current = newBody(g.x, g.y, g.x > window.innerWidth / 2 ? -1 : 1);
      let ev: "arrived" | null = null;
      const prev = lastGoal;
      lastGoal = { x: g.x, y: g.y };
      if (stickRef.current && b.settled && Math.hypot(b.x - prev.x, b.y - prev.y) < 4 && (prev.x !== g.x || prev.y !== g.y)) {
        b.x = g.x;
        b.y = g.y;
      }
      if (!enteringRef.current) {
        // Waiting off-screen: just keep to the spot (the screen size may still be settling).
        Object.assign(b, { x: g.x, y: g.y, vx: 0, vy: 0, phase: "ground", settled: false });
        b.facing = g.x > window.innerWidth / 2 ? -1 : 1;
      } else if (reduceRef.current) {
        const moved = b.x !== g.x || b.y !== g.y;
        Object.assign(b, { x: g.x, y: g.y, vx: 0, vy: 0, phase: "ground", settled: true });
        if (moved) ev = "arrived";
      } else ev = stepBody(b, g, dt);

      petMotion.atGoal = enteringRef.current && b.phase === "ground" && Math.abs(b.x - g.x) < 3 && Math.abs(b.y - g.y) < 3 && Math.hypot(b.vx, b.vy) < 12;
      if (hopWaiters.length && b.phase === "ground") hopWaiters.splice(0).forEach((r) => r());
      const f = petMotion.frame;
      f.vx = b.vx;
      f.vy = b.vy;
      f.speed = b.phase === "air" ? Math.abs(b.vx) : Math.hypot(b.vx, b.vy);
      f.facing = b.facing;
      f.phase = b.phase;
      f.phaseT = b.phase === "crouch" ? 1 - b.timer / CROUCH_SECS : b.phase === "land" ? 1 - b.timer / LAND_SECS : 0;
      f.gait = b.gait;
      f.stride = b.stride;

      if (petRef.current) petRef.current.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0)`;
      const layer = layerRef.current;
      if (layer) {
        layer.style.setProperty("--pet-x", `${b.x.toFixed(1)}px`);
        layer.style.setProperty("--pet-y", `${b.y.toFixed(1)}px`);
      }
      petCenter.current = { x: b.x + PET.width / 2, y: b.y + PET.height / 2 };
      const moving = Math.hypot(b.vx, b.vy) > 4 || b.phase !== "ground";
      if (moving !== wasMoving) {
        wasMoving = moving;
        setTravelling(moving);
      }
      if (ev === "arrived") arriveRef.current();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      petMotion.hop = null;
      hopWaiters.splice(0).forEach((r) => r());
    };
  }, []);

  const shownState: PetPose = hover && petState === "idle" && !placement && !reaction && !travelling ? "hover" : petState;

  // ── Bubble placement ──
  // In a full-screen view (the demo game) the caption is a narrow strip beside the pup, so it never covers the game.
  const bubbleWidth = Math.min(view && !run ? 240 : bubbleCards.length ? 360 : 320, viewport.width - 32);
  const beside = !!guidePlacement && (guidePlacement.side === "above" || guidePlacement.side === "below");
  const roomRight = viewport.width - (pos.x + PET.width);
  const besideX = roomRight >= bubbleWidth + 24 ? pos.x + PET.width + 4 : pos.x - bubbleWidth - 4;
  const bubbleAbove = !beside && pos.y > 200;
  // Overlays follow the pup as it walks: positioned from its live position (--pet-x / --pet-y, set by
  // the physics loop), clamped on screen with CSS.
  const follow = (dx: number, dy: number, minX: number, maxX: number) => ({
    left: `clamp(${minX}px, calc(var(--pet-x) + ${dx}px), ${Math.max(minX, maxX)}px)`,
    top: `calc(var(--pet-y) + ${dy}px)`,
  });
  const bubbleDx = beside ? besideX - pos.x : PET.width / 2 - bubbleWidth / 2;
  const bubbleDy = beside ? PET.height / 2 : bubbleAbove ? 14 : PET.height - 4;
  const bubblePos = follow(bubbleDx, bubbleDy, 16, viewport.width - bubbleWidth - 16);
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
    <div className="pet-layer" ref={layerRef} aria-live="polite" data-capture-skip style={{ ["--pet-x" as string]: "-400px", ["--pet-y" as string]: "0px" }}>
      {/* Spotlight */}
      <AnimatePresence>
        {targetRect && (
          <motion.div
            key="spot"
            ref={(el: HTMLDivElement | null) => {
              spotRef.current = el;
              if (el) measureNow.current(); // placed before its first paint
            }}
            className="pet-spot"
            // Position and size are set directly by the tracking loop above; React only fades it.
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={{ duration: 0.2 }}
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
            style={{ width: bubbleWidth, ...bubblePos }}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1, y: bubbleShift }}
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
                <button type="button" className="primary" onClick={run && run.status !== "done" ? guide.completeStep : guide.dismiss}>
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
            style={follow(PET.width / 2, 18, 0, viewport.width)}
            animate={{ opacity: 1, scale: 1, y: 0 }}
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
            style={follow(PET.width - 350, 6, 16, viewport.width - 350)}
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
            <p className="pet-intro-title">Hi, I&apos;m {PET_NAME}!</p>
            <p className="pet-intro-body">Need any help? I can show you how Janus turns a freight order into cash in the bank. Tap a button, or {voice.wakeWaitingForClick ? <>click anywhere and say “Okay {PET_NAME}”.</> : <>just say “Okay {PET_NAME}”.</>}</p>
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
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            style={{ x: "-50%", translateY: "-100%", ...follow(PET.width / 2, 24, 70, viewport.width - 70) }}
          >
            {quip}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sound is blocked until the first click: say so, right by the pup */}
      <AnimatePresence>
        {audioBlocked && !voice.muted && (
          <motion.div key="blocked" className="pet-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={follow(PET.width / 2 - 135, -30, 8, viewport.width - 290)}>
            Tap anywhere on the page so I can talk
          </motion.div>
        )}
        {/* Hands-free waits for the first click: say so, so "Okay Jano" never seems ignored */}
        {voice.wakeWaitingForClick && !audioBlocked && !intro && !panelOpen && (
          <motion.div key="click-first" className="pet-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={follow(PET.width / 2 - 150, -30, 8, viewport.width - 320)}>
            Click anywhere on the page, then say “Okay Jano”
          </motion.div>
        )}
        {/* The click opened the microphone: say when it is really listening, so the first command isn't lost */}
        {micHint && !voice.wakeWaitingForClick && !audioBlocked && !intro && !panelOpen && !showBubble && petState === "idle" && (
          <motion.div key={micHint} className="pet-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={follow(PET.width / 2 - 110, -30, 8, viewport.width - 250)}>
            <Mic size={12} /> {micHint === "live" ? `I'm listening. Say “Okay ${PET_NAME}”` : "Turning my ears on…"}
          </motion.div>
        )}
        {/* Muted: say so while it talks, so silence never looks like a broken voice */}
        {voice.muted && showBubble && (
          <motion.div key="muted" className="pet-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={follow(PET.width / 2 - 135, -30, 8, viewport.width - 290)}>
            Voice is off. Say “voice on” to hear me
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hover hint */}
      <AnimatePresence>
        {hover && !quip && !placement && !panelOpen && petState === "idle" && !intro && !view && (
          <motion.div className="pet-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={follow(PET.width / 2, 6, 0, viewport.width)}>
            <Mic size={12} /> {voice.wake ? `Say “Okay ${PET_NAME}”` : sleeping ? "Shh… tap to wake me" : `Tap to talk to ${PET_NAME}`}
          </motion.div>
        )}
      </AnimatePresence>

      {/* The pup */}
      {arrived && (
        <button
          ref={petRef}
          type="button"
          data-testid="companion-pet"
          aria-label={panelOpen ? `Close ${PET_NAME}` : `Talk to ${PET_NAME}`}
          className="pet-button"
          // Placed by the physics loop; this constant start is applied once and never again.
          style={{ width: PET.width, height: PET.height, left: 0, top: 0, transform: "translate3d(-400px, 0, 0)" }}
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
          <Pet3D
              state={shownState}
              lookAngle={guidePlacement?.angle ?? null}
              gazeRef={gazeRef}
              gazeOn={petState === "idle" || petState === "listening"}
              reaction={reaction}
              sleeping={sleeping}
              rest={petState === "idle" && !travelling && !placement && !hover ? rest : "stand"}
              voiceLevel={voice.listening ? micLevel : 0}
              size={PET.width}
              reduceMotion={reduceMotion}
            />
          {voice.listening && (
            <span className="pet-listening">
              <i />
              <i />
              <i /> Listening
            </span>
          )}
        </button>
      )}
    </div>
  );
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
