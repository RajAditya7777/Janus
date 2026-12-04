"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Mic, Square, Volume2, VolumeX, X } from "lucide-react";
import { PET_NAME } from "@/lib/companion/registry";
import type { WorkflowId } from "@/lib/companion/workflows";
import { useMicLevel } from "@/lib/companion/mic-level";
import { waitForPet } from "@/lib/companion/pet-motion";
import { useCompanion } from "./CompanionProvider";

type Preset = { label: string; hint: string; journey?: WorkflowId; ask?: string; pdf?: true };

const PRESETS: Preset[] = [
  { label: "Show me a demo", hint: "Book a call by voice or by click", journey: "book_demo" },
  { label: "How does Janus work?", hint: "Order to cash, on the Platform page", journey: "how_it_works" },
  { label: "Take the website tour", hint: "The home page in a minute", journey: "janus_tour" },
  { label: "What does Janus integrate with?", hint: "Systems, documents, carriers", journey: "show_integrations" },
  { label: "Who is behind Janus?", hint: "The doctrine and founders", journey: "doctrine_tour" },
  { label: "Help me fill the custom form", hint: "Box by box", journey: "custom_form_help" },
  { label: "Find my money leaks", hint: "Live freight data", ask: "Where am I losing money on my shipments?" },
  { label: "Audit an invoice PDF", hint: "Upload a file", pdf: true },
];

/**
 * The voice panel. No chat box: the visitor speaks (tap, or hold ⌥ Space anywhere) or picks a
 * suggestion. As soon as they stop talking the panel steps aside and the pup answers out loud,
 * in its speech bubble, walking to the part of the page it is talking about.
 */
export function CompanionPanel() {
  const { panelOpen, setPanelOpen, petState, voice, toggleMic, setMuted, setWake, input, uploadPdf, startJourney, run } = useCompanion();
  const fileRef = useRef<HTMLInputElement>(null);
  const level = useMicLevel();
  // The pup walks over to the panel first; the panel opens once it has arrived beside it.
  const [pupThere, setPupThere] = useState(false);
  useEffect(() => {
    if (!panelOpen) return setPupThere(false);
    let alive = true;
    void waitForPet(3_500).then(() => alive && setPupThere(true));
    return () => {
      alive = false;
    };
  }, [panelOpen]);

  // Push-to-talk anywhere: hold Alt (Option) + Space.
  useEffect(() => {
    let held = false;
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && e.altKey && !held && !e.repeat) {
        e.preventDefault();
        held = true;
        if (!voice.listening) toggleMic();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (held && (e.code === "Space" || e.key === "Alt")) held = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [toggleMic, voice.listening]);

  // A journey takes the stage: the panel steps aside.
  useEffect(() => {
    if (run && panelOpen) setPanelOpen(false);
  }, [run, panelOpen, setPanelOpen]);

  const transcribing = voice.interim === "Transcribing…";
  const live = voice.listening && voice.interim && voice.interim !== "…" && !transcribing ? voice.interim : null;
  const loadingModel = voice.engine === "local" && voice.model.state === "loading";

  const runPreset = (p: Preset) => {
    if (p.pdf) return fileRef.current?.click();
    setPanelOpen(false);
    if (p.journey) return startJourney(p.journey);
    if (p.ask) input(p.ask);
  };

  const buttonLabel = loadingModel
    ? `Preparing voice… ${Math.round(voice.model.progress * 100)}%`
    : transcribing
      ? "Got it…"
      : voice.listening
        ? voice.interim === "…"
          ? "Listening…"
          : "Speak now"
        : petState === "speaking"
          ? "Tap to interrupt and speak"
          : "Tap to speak";

  return (
    <AnimatePresence>
      {panelOpen && pupThere && (
        <motion.section
          key="dock"
          className="jd"
          role="dialog"
          aria-label={`Ask ${PET_NAME}`}
          data-capture-skip
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } }}
          exit={{ opacity: 0, y: 12, scale: 0.97, transition: { duration: 0.18 } }}
          style={{ transformOrigin: "bottom left" }}
        >
          <header className="jd-head">
            <p className="jd-eyebrow">[Ask {PET_NAME}]</p>
            <div className="jd-tools">
              <button type="button" onClick={() => setMuted(!voice.muted)} aria-label={voice.muted ? "Turn voice on" : "Turn voice off"} title={voice.muted ? "Voice is off" : "Voice is on"}>
                {voice.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <button type="button" onClick={() => setPanelOpen(false)} aria-label="Close">
                <X size={17} />
              </button>
            </div>
          </header>

          <div className="jd-intro">
            <h3>How can I help?</h3>
            <p>Ask out loud. I&apos;ll answer, and show you where it is on the page.</p>
          </div>

          <button type="button" className={`jd-talk ${voice.listening ? "on" : ""} ${transcribing ? "busy" : ""}`} onClick={toggleMic} disabled={loadingModel && !voice.listening} aria-label={voice.listening ? "Stop listening" : "Start speaking"}>
            <span className="jd-talk-icon">{voice.listening ? <Square size={12} fill="currentColor" /> : <Mic size={17} />}</span>
            <span className="jd-talk-label">{buttonLabel}</span>
            <span className="jd-meter" aria-hidden>
              {[0.6, 1, 0.75, 0.9, 0.5].map((k, i) => (
                <i key={i} style={{ transform: `scaleY(${voice.listening ? 0.2 + Math.min(1, level * 1.6) * k : 0.2})` }} />
              ))}
            </span>
            {loadingModel && <span className="jd-progress" style={{ width: `${voice.model.progress * 100}%` }} />}
          </button>
          <label className="jd-wake">
            <span>
              <b>Hands-free</b>
              <em>Just say “Okay Jano” or “Hey Jano”, anywhere on the site</em>
            </span>
            <input type="checkbox" role="switch" checked={voice.wake} onChange={(e) => setWake(e.target.checked)} aria-label="Hands-free wake word" />
            <i aria-hidden />
          </label>
          {live && <p className="jd-live">“{live}”</p>}
          {voice.micError && <p className="jd-err">{voice.micError}</p>}
          {voice.engine === "local" && voice.model.state === "error" && <p className="jd-err">Voice couldn&apos;t load in this browser. Use the suggestions below.</p>}

          <p className="jd-section">Suggested</p>
          <ul className="jd-list">
            {PRESETS.map((p) => (
              <li key={p.label}>
                <button type="button" onClick={() => runPreset(p)}>
                  <span>
                    <b>{p.label}</b>
                    <em>{p.hint}</em>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
              </li>
            ))}
          </ul>

          <footer className="jd-foot">
            Hold <kbd>⌥</kbd> <kbd>Space</kbd> to talk from anywhere. {PET_NAME} never submits or pays for you.
          </footer>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setPanelOpen(false);
                void uploadPdf(f);
              }
              e.target.value = "";
            }}
          />
        </motion.section>
      )}
    </AnimatePresence>
  );
}
