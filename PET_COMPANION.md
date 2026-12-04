# Jano, the Janus pet companion

The site is a clone of every janus.solutions page: Home, Platform, Integrations, Doctrine, For Investors,
Terms, Privacy and Imprint. "Schedule a Demo" opens the same Cal.com calendar as the live site.
Jano only guides inside these pages and that calendar. It never opens pages, games or forms of its own.

Journeys (`lib/companion/workflows.ts`):
- **how_it_works:** Platform → the order-to-cash diagram, step by step.
- **platform_tour:** the whole Platform page, scrolling down section by section.
- **book_demo:** the official calendar, guiding you to pick a day, a time and fill your details. You press Confirm. It also starts on its own when the visitor opens the calendar themselves ("Speak with our team"). For the smaller "Schedule a Demo" drop-down, Jano walks over and points at it.
- **janus_tour:** the whole home page, top to bottom.
- **explain_intelligence / explain_settlement / explain_finance:** the matching Platform sections.
- **show_integrations:** Integrations.
- **doctrine_tour:** Doctrine.
- **investors_tour:** For Investors.
- **custom_form_help:** the Platform custom development form, box by box.
- **live_freight_health:** your freight-mcp numbers.
- **go_to_page:** "take me to the investors page". Jano flies to that page's link in the menu bar and taps it. On narrow screens it taps the menu button first. Once the page opens, it gives a two-sentence summary. "Explain the investors page" runs the full tour instead. The only things Jano ever taps are these site links and the menu button.

Jano is a 3D robot that lives on every page. It greets new visitors and explains Janus. It runs an
interactive "follow one shipment" money-flow story, reads live freight data from freight-mcp, audits
invoice PDFs and fills the demo form. It walks to real buttons and points at them, and you can talk to it.
It **never** clicks, submits, sends, pays or finances anything. The visitor presses the last button.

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
| 3D robot (three.js, LED face drawn on a canvas) | `components/companion/Pet3D.tsx` |
| Movement, spotlight, bubbles, first-visit intro | `components/companion/PetLayer.tsx` |
| Chat with voice and PDF upload | `components/companion/Panel.tsx` |
| Money-flow game, demo form, freight dashboard | `components/companion/MoneyFlow.tsx`, `Views.tsx` |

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
   - `point`, `show`, `request_input`, `call_tool`, `wait_for_user_action`, `celebrate`.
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
