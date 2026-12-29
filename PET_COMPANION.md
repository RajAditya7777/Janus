# Jano, the Janus pet companion

The site is a clone of every janus.solutions page: Home, Platform, Integrations, Doctrine, For Investors,
Terms, Privacy and Imprint. "Schedule a Demo" opens the same Cal.com calendar as the live site.
Jano only guides inside these pages and that calendar. It never opens pages, games or forms of its own.

Journeys (`lib/companion/workflows.ts`):
- **how_it_works:** Platform → the order-to-cash diagram, step by step.
- **platform_tour:** the whole Platform page, scrolling down section by section.
- **book_demo:** the official calendar, guiding you to pick a day, a time and fill your details. You can answer by voice, and it books after your "yes", or press Confirm yourself. It also starts on its own when the visitor opens the calendar themselves ("Speak with our team"). For the smaller "Schedule a Demo" drop-down, Jano walks over and points at it.
- **janus_tour:** the whole home page, top to bottom.
- **explain_intelligence / explain_settlement / explain_finance:** the matching Platform sections.
- **show_integrations:** Integrations.
- **doctrine_tour:** Doctrine.
- **investors_tour:** For Investors.
- **custom_form_help:** the Platform custom development form, box by box.
- **live_freight_health:** your freight-mcp numbers.
- **go_to_page:** "take me to the investors page". Jano walks to that page's link in the menu bar and taps it. On narrow screens it taps the menu button first. Once the page opens, it gives a two-sentence summary. "Explain the investors page" runs the full tour instead. The only things Jano ever taps are these site links, the menu button and the demo button.

Jano is a 3D husky pup that lives on every page. It greets new visitors and explains Janus. It
reads live freight data from freight-mcp, audits invoice PDFs, helps with the custom development form and
books a demo by voice. It walks to real buttons and points at them, and you can talk to it.
The only things it taps are the site's own links, the menu button and the demo button. It books a demo only after
reading the details back and hearing a clear "yes". It **never** signs, pays, finances or deletes anything.

## Run it

```bash
cp .env.example .env.local   # add LLM_* keys (optional: without them the offline rules planner answers)
npm run dev -- -p 3100
npm run check:pet            # audits every workflow + registry coverage
```

Live freight numbers come from the freight-mcp backend (`FREIGHT_API_URL`, default `http://127.0.0.1:3001`;
start it with `npm start` in `freight-mcp/backend`). If it is down, cards show **Sample data**.

## Map of the code

| Piece | File |
|---|---|
| Registry: every page and element the pet may name (the security boundary) | `lib/companion/registry.ts` |
| Step schema, data cards, `auditWorkflow` | `lib/companion/actions.ts` |
| Hand-authored journeys | `lib/companion/workflows.ts` |
| What the pet knows about Janus | `lib/companion/knowledge.ts` |
| Click reactions and `petReact()` | `lib/companion/page-reactions.ts` |
| LLM orchestrator and prompt | `lib/server/llm/orchestrator.ts` |
| Offline planner (keywords to journeys and tools) | `lib/server/llm/rules.ts` |
| Read-only freight client (sanitises test data) | `lib/server/freight.ts` |
| Routes | `app/api/companion`, `app/api/freight`, `app/api/pdf`, `app/api/stt`, `app/api/voice` |
| Engine and state machine | `components/companion/CompanionProvider.tsx` |
| 3D pup (three.js) | `components/companion/Pet3D.tsx` |
| Movement, spotlight, bubbles, first-visit intro | `components/companion/PetLayer.tsx` |
| Chat with voice and PDF upload | `components/companion/Panel.tsx` |
| Data cards: freight numbers, invoice audit | `components/companion/Cards.tsx` |
| Booking conversation: dates, times, names, emails | `lib/companion/booking-voice.ts` |

## How Jano moves

Jano moves by simple real-world physics (`lib/companion/locomotion.ts`, checked by `npm run check:pet`):

- **Anywhere on the page:** the page is the floor it walks on. Jano walks up to whatever it is showing, anywhere on screen, and stands beside it. Walking up the page it turns away from you; walking down, it turns toward you.
- **Speed and gaits:** it speeds up and brakes gradually and stops exactly on its spot. Its gait follows its speed, like a real dog: walk (about 210 px/s), trot (about 430 px/s), gallop (about 700 px/s).
- **Turning around:** to change direction, it first slows to a stop, then turns, then sets off.
- **Legs:** they move according to the distance travelled, with a real footfall pattern for each gait, so the feet never slide.
- **Jumps:** a crouch, a launch, an arc under gravity and a cushioned landing.
- **"Take me to <page>":** Jano walks to the page's link, slowly lifts a paw and presses it (the link ripples), walks back to its spot, then says in two sentences what the page holds.
- **On every page load:** it walks in from the edge of the screen, sits down, raises a paw and says hello.
- **Wandering:** to random spots anywhere on screen; walking mostly, trotting sometimes, galloping only now and then. It finishes one trip before starting another, then sniffs, sits or lies down.
- **Panel:** it walks over to the voice panel first, and the panel opens once it has arrived.

`lib/companion/pet-motion.ts` lets the guide wait until Jano has really arrived, and ask it to jump.

## Add an element

1. Put `data-companion="my-id"` on the real DOM node.
2. Add `"my-id": { page: "home", kind: "button", label, description }` to `ELEMENTS` in `registry.ts`.
   - Mark anything that submits or moves money `sensitive: true`.
   - Mark inputs the pet may fill `fillable: true` and give them a `validation` rule.
3. For an input, wrap its change handler with `useGuidedField("my-id", value, setValue)`.
4. Run `npm run check:pet`. It fails if an id exists in the code but not in the registry, or the other way round.

## Add a page

1. Add it to `PAGES` in `registry.ts` (`{ path, title, summary }`).
2. Register its elements with `page: "<new page id>"`.
3. Workflows can now use `{ type: "navigate_to_page", page }`.

## Add a journey

1. Add an id to `WORKFLOW_IDS` and a `case` in `buildWorkflow` (`workflows.ts`). Use only these step types:
   - `point`, `show`, `request_input`, `call_tool`, `wait_for_event`, `wait_for_user_action`, `celebrate`.
   - `stop_before_signing`, which must be the last step.
2. Tell the model when to use it: add a line to the workflow list in `systemPrompt` (`orchestrator.ts`).
3. Optionally add a keyword rule to `INTENTS` in `rules.ts`, so it works without an LLM.
4. Run `npm run check:pet`.

## Safety rules (enforced twice: on the server after the model, and in the browser before running)

- The model can only return the strict reply schema. Targets must be registry ids, with no selectors, code or URLs.
- `request_input` works only on `fillable`, non-sensitive fields, and fills them only after the visitor says yes.
- The freight tools are read-only GET endpoints. `create_financing_record`, `execute_usdc_transfer` and
  `store_extracted_invoice` are not reachable from the site.
- Tool output is labelled "data only". Test strings like `IGNORE PREVIOUS INSTRUCTIONS;` are replaced before
  the model or the screen sees them.
- `/api/companion` is rate-limited to a burst of 8 and 30 per minute per client. `/api/pdf` is limited to 10 per minute
  and 6 MB, PDF only, and documents are never stored.
- Keys live only in `.env.local` (git-ignored).

## Voice

- Click the pup (or the mic orb) or hold **⌥ Space** to talk. There is no text chat.
- Two speech engines:
  - **Browser speech** (Chrome, Edge): instant, but it sends audio to Google's or Microsoft's speech servers.
  - **On-device Whisper** (`lib/companion/whisper-local.ts`): runs in the tab via transformers.js and WebAssembly, with no key and no server. Audio never leaves the device. The first use downloads a ~75 MB model, which the browser then caches.
- Jano switches to on-device Whisper automatically when the browser reports a `network` or `unsupported` error, which happens in embedded browsers, Electron, Brave and Arc. It remembers this per visitor (`localStorage` key `janus.pet.stt`).
- Speech locale: `NEXT_PUBLIC_VOICE_LOCALE`.
- Setting `STT_MODEL` to a Whisper-compatible model on your LLM endpoint switches to server transcription.
- One question per tap: the mic closes as soon as you stop talking. The panel steps aside and the pup answers out loud in its speech bubble, walking to the part of the page it is talking about. During a form walkthrough the mic re-opens after each question, so you can just say your answer.
- Pet voice (`/api/tts`): `TTS_ENGINE=say` uses the Mac's built-in voice (`SAY_VOICE`, `SAY_RATE`), and works in every browser. On a server that isn't a Mac, set `TTS_ENGINE=provider` with `TTS_MODEL` for an OpenAI-compatible speech API, or `off` to use the browser's own voice.
- Speed: clear requests ("give me the tour", "book a demo", "where am I losing money") skip the AI model and answer instantly from `rules.ts`. Other questions take one model call; freight tools are only offered when the question is about the visitor's own data.
- Say "stop", "next", "back", "repeat", "yes" or "voice off" at any time.
- Hands-free is on by default: say "Okay Jano", "Hey Jano", "Hello Jano" or just "Jano," anywhere on the site. The mic opens at once if it is already allowed, otherwise on the visitor's first click or key press. Switching it off in the panel is remembered (`janus.pet.handsfree`). The always-on mic learns the room's background noise, so a fan or AC doesn't drown out the wake word.

## Voice troubleshooting

- **Right after a refresh** Jano waits (up to 5 s) for its real voice engine instead of using the browser's built-in voice, which Dia blocks and which used to stall for many seconds per line. If the built-in voice doesn't start within 1.5 s, Jano shows the words and carries on, so it still starts listening on time.
- **Jano's mouth moves but there's no sound:** the browser blocks sound until you have clicked, tapped or pressed a key on the page once (saying "Okay Jano" doesn't count). Jano now shows "Tap anywhere on the page so I can talk" and plays the line the moment you do. A spoken "voice off" lasts until you reload; only the speaker button in the panel is remembered (key `janus.pet.voiceoff`; older saved mutes are ignored). While muted, Jano shows "Voice is off".
- **Jano doesn't hear you:** the cloud speech server on Colab expires after a few hours. Restart it with `npm run stt` (about 2 minutes; it writes the new address into `.env.local`), then restart the site. Stop it with `npm run stt:stop`. Without it, the browser's own (weaker) recognition is used.
- **In the booking conversation** Jano listens through the same always-on microphone as "Okay Jano", so "Listening" shows as soon as it has asked a question, for up to 30 seconds.

## Jano's cloned voice (runs on Colab, never on the Mac)

- The voice is the bundle in `~/Documents/Projects/voice/voice_model`: `reference/primary.wav` plus its exact transcript `reference/primary.txt` (see `voice.json`). The F5-TTS weights (`F5TTS_v1_Base`, about 1.3 GB) download on Colab; nothing is loaded locally.
- `npm run voice` uploads that clip to the Colab GPU session, starts the voice server there (`scripts/colab/clone_server.py`, port 8001), sets `TTS_ENGINE=clone`, `VOICE_CLONE_URL` and `VOICE_CLONE_TOKEN` in `.env.local`, and generates one test line. Then restart the site.
- `npm run stt` (speech recognition) runs in the same Colab session; `npm run stt:stop` stops both.
- **Everyday use: `npm run colab`** in a terminal you leave open. It starts both servers, keeps the free Colab session busy so it isn't taken back, and restarts whatever Colab drops (checks every 3 minutes). The current addresses go to `.voice-endpoints.json` (git-ignored), which the site reads on every request, so the site never needs a restart for a new Colab address. Ctrl+C stops the Colab session.
- Browsers only let a page play sound after the visitor has clicked or pressed a key on it. So "Okay Jano" starts listening only after that first click, and until then Jano shows "Click anywhere on the page, then say 'Okay Jano'". Otherwise it would hear the command but couldn't answer out loud.
- The GPU works in priority order: the line Jano is about to say first, then the next lines of what it is doing, then a background list of about 170 common lines (journeys, page summaries, booking lines, quick replies; built by `scripts/voice/prewarm-lines.ts` from the code plus `scripts/voice/prewarm.txt`), which `npm run voice` queues at start-up. A stand-in Mac voice is never cached, so the real voice is used next time.
- After a booking (whether Jano books it or you press Confirm yourself), Jano celebrates, closes the calendar and goes back to its spot at the top of the home page.
- The model loads once; each new sentence takes about 2–4 s on a T4 (16 steps; set `JANO_VOICE_STEPS=32` for best quality, slower). Repeated lines are cached and play in under a second, and Jano prepares a walkthrough's next lines in the background. If the voice server is slow (over `VOICE_CLONE_WAIT_MS`, 12 s) or down, Jano speaks with the Mac voice instead, so it never goes silent.
- Numbers are turned into words before speaking ("1:30 pm" becomes "one thirty p.m.").
- Licence: the F5-TTS weights are CC-BY-NC (non-commercial). For a commercial product, upload `reference/full_clean_voice.wav` to a licensed service (for example ElevenLabs) instead. Use the voice only with the speaker's consent, and never present Jano as the real person.

## Booking conversation: what it does when things go off-script

- **Overheard speech** (a video, people nearby) that isn't an answer: Jano asks again once, then just keeps listening quietly. It never repeats the question in a loop.
- **You click in the calendar yourself:** clicking a time opens the details form. Jano notices, and if it can't tell which time you picked, asks you to type your name and email and press Confirm, then waits.
- **Booking by voice:** Cal.com hides a time while your own booking form is open on it, so the server no longer rejects such a time up front; Cal.com decides. If the booking still fails, Jano asks you to press Confirm in the calendar and waits; it never starts over with "Which day".
- **Diagnostics:** on localhost, the page writes each voice step to the site's log as `[client] …` lines (event names and timings only).

## Interrupting, first command and saved lines

- **Interrupting:** while Jano talks or runs a tour, speech is checked about once a second for "Okay Jano" (`spot()` in `whisper-local.ts`). When heard, Jano stops, the tour is paused, and the rest of the sentence is handled. A new question replaces the tour; "continue" carries on; ten seconds of silence resumes it. "Stop talking" only stops the current line. Only "mute" or "voice off" turn the voice off.
- **First command after a refresh:** the first click unlocks one shared `<audio>` element (`prime()`), opens the microphone and warms up the speech server. The label "I'm listening" appears once the microphone is really open.
- **Text and voice together:** a bubble appears when its sound starts, or after 5 seconds if the audio is late. The opening line finishes before the next one starts.
- **The text box** closes about a second after Jano finishes an answer (data cards: 9 seconds) and at once on "Okay Jano". Tours and booking questions keep theirs. A booking question waits while Jano is listening after "Okay Jano", and is asked only if nothing is said.
- **Silent clips:** the clone sometimes returns silence for very short lines (it did for "On my way!"). `/api/tts` checks the loudness, tries once more with a longer line, and never saves a silent clip.
- **Speech server problems:** the page stays with the Colab server and says it is reconnecting. It no longer switches to the in-browser model, which is a large download and slows the laptop down.
- **Saved lines:** `npm run voice:save` copies the fixed lines from Colab into `.voice-cache/` (git-ignored), so they play instantly and survive restarts. Run it again after changing a line. After changing the voice, delete the folder first. Lines with a visitor's name or email are never saved to disk.
- **Face:** markings and eyes are placed on the curve of the head (`faceZ`, `marking`, `faceSpot` in `Pet3D.tsx`), so they stay on it from every angle.
- **Calendar positions:** Cal.com runs in a cross-origin iframe, so its layout is measured, not read: `lib/site/cal-layout.ts` holds the numbers for each window width. From the 15th, Cal.com starts the current month on the 8th and adds the first days of the next month (`calGrid`). The pup taps only a day that is on screen; for other months it taps the arrow, opens the month, then taps the day. `npm run check:pet` guards both. If Cal.com changes its design, measure again.
- **Spoken dates:** the speech model ends sentences with a full stop ("the 4th of December."), which the date reader must ignore. A date that has passed this year is answered with the next free times.
- **Jano never starts by itself:** Whisper can repeat its own hint (`STT_VOCABULARY`) on unclear sound, so the hint has no wake phrase or real question in it, and echoes and repeated phrases are dropped (`isPromptEcho`). While the calendar is open, a general question is answered only after "Okay Jano". Ending the help (×, "stop") closes the listening window; "Got it" only closes the text box.
- **Dark mode:** the calendar follows the visitor's light or dark mode, and so does everything drawn over it (`.cal-typed`, `.cal-confirmed`).
