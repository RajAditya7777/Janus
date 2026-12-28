# Jano: a 3D voice guide that lives on your website

![Jano walks to a menu link, taps it and explains the page](docs/media/jano.webp)

**Say "Okay Jano, take me to the integrations page."** A small 3D husky walks across the screen, taps the link, and tells you out loud what the page is about. Ask a question and it answers. Say "book me a demo" and it walks you through the calendar by voice.

This repo is a rebuild of the [Janus](https://janus.solutions) marketing site ("The Financial OS for Global Freight") with Jano on top.

**[▶ Watch the video, with sound](docs/media/jano-demo.mp4)**

| Explaining | Happy | Guiding |
|---|---|---|
| ![Jano explaining Janus](docs/media/jano-explaining.jpg) | ![Jano with heart eyes](docs/media/jano-happy.jpg) | ![Jano pointing at a step of the order-to-cash flow](docs/media/jano-guiding.jpg) |

> **About this project.** This is an independent concept, not an official Janus product. Jano speaks in an **AI-cloned voice**, used with the speaker's permission. The Janus name, brand, copy, images and fonts belong to their owners.

## Contents

- [What Jano can do](#what-jano-can-do)
- [System design](#system-design)
- [How one spoken command works](#how-one-spoken-command-works)
- [The parts in detail](#the-parts-in-detail)
- [Safety](#safety)
- [Run it](#run-it)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Limits](#limits)

## What Jano can do

- **Listen hands-free.** Say "Okay Jano" after your first click on the page. You can also interrupt it mid-sentence.
- **Go places.** "Take me to the investors page": it walks to the menu link, taps it, and sums up the page in two sentences.
- **Explain.** "How does Janus work?" starts a guided walk through the real page, one highlighted element at a time.
- **Answer questions** about Janus from a fixed set of facts. It says so when the site doesn't publish something, such as prices.
- **Book a demo by voice.** It asks for a day, time, name, email and notes, reads everything back, and books only after a clear "yes".
- **Show freight numbers** (unpaid invoices, cost overruns) from an optional read-only backend.
- **Behave like a pet.** It walks, trots, gallops, sniffs, naps, and gets heart eyes when you hover over it.

## System design

```mermaid
flowchart LR
  subgraph Browser
    Mic[Microphone] --> VAD[Voice activity detection]
    VAD --> Wake[Wake word and commands]
    Wake --> Engine[Companion engine<br/>state machine]
    Engine --> Guide[Guide<br/>walk, highlight, tap]
    Guide --> Pet[3D pup<br/>three.js + physics]
    Engine --> Player[Audio player + speech bubble]
  end

  subgraph Next.js server
    STT["/api/stt"]
    Companion["/api/companion"]
    TTS["/api/tts"]
    Booking["/api/booking"]
    Freight["/api/freight"]
    Planner{Planner}
    Rules[Rules]
    LLM[LLM orchestrator]
    Audit[Schema + registry audit]
  end

  subgraph Colab GPU
    Whisper[Whisper large-v3]
    F5[F5-TTS voice clone]
  end

  VAD -- audio clip --> STT --> Whisper
  Engine -- question + page --> Companion --> Planner
  Planner -- clear request --> Rules --> Audit
  Planner -- open question --> LLM --> Audit
  Audit -- speech + safe steps --> Engine
  Engine -- line to say --> TTS --> F5
  TTS -. saved lines .-> Disk[(.voice-cache)]
  Engine -- after a spoken yes --> Booking --> Cal[Cal.com]
  Engine --> Freight --> MCP[freight-mcp backend]
  LLM -. model API .-> Model[Any OpenAI-compatible model]
```

Three decisions shape the design:

1. **The model never controls the page.** It picks from a fixed list of page elements and journeys. The browser turns those ids into movement and highlights. The model can't send a selector, a URL or code.
2. **Fast paths come first.** Clear requests ("book a demo", "take me to…") skip the model and are planned by rules in milliseconds. If the model is slow, down or not configured, the same rules answer.
3. **Heavy work stays off the laptop.** Speech recognition and voice generation run on a free Colab GPU. The site itself is an ordinary Next.js app, comfortable on an 8 GB Mac.

## How one spoken command works

```mermaid
sequenceDiagram
  actor V as Visitor
  participant B as Browser
  participant S as Next.js server
  participant G as Colab GPU
  V->>B: "Okay Jano, take me to integrations"
  B->>B: Detects the end of the sentence
  B->>S: POST /api/stt (audio)
  S->>G: Whisper large-v3
  G-->>B: Text
  B->>B: Finds the wake word, removes it
  B->>S: POST /api/companion (text, page)
  S->>S: Rules match "go to page"
  S-->>B: Speech + journey, checked against the registry
  par Voice
    B->>S: POST /api/tts
    S-->>B: Saved line, or a new one from F5-TTS
  and Movement
    B->>B: Jano walks to the link and taps it
  end
  B-->>V: The page opens and Jano explains it
```

The bubble reveals its words in step with the audio, and the next lines of a tour are generated while the current one plays.

## The parts in detail

### Element registry
`lib/companion/registry.ts` lists every page and element Jano may refer to. Each one matches a `data-companion="…"` attribute in the page. A check fails if the two ever get out of sync.

### Planner
`/api/companion` sends each request down one of two paths:

| Path | Used for | Where |
|---|---|---|
| **Rules** | Clear requests, hand-written answers, and every model failure | `lib/server/llm/rules.ts` |
| **Model** | Open questions, with a strict reply format | `lib/server/llm/orchestrator.ts` |

Both return the same reply: what to say, plus an optional journey. Journeys are written by hand in `lib/companion/workflows.ts`, from a few step types such as `navigate_to_page`, `point` and `request_input`.

### Voice in
- A voice activity detector cuts the microphone stream into phrases and adapts to background noise.
- Whisper turns each phrase into text. The wake-word parser accepts many ways of hearing "Okay Jano".
- Jano ignores echoes of its own voice, room noise and phrases that don't answer its question.
- Without a speech server, the browser's own recognition or an in-browser Whisper model takes over.

### Voice out
- F5-TTS generates each sentence on the GPU from a short reference clip. Lines about to be spoken go ahead of lines being prepared.
- Fixed lines can be saved to disk, so they play at once. Lines with a visitor's name or email are never saved to disk.
- Silent or late clips are detected. On a Mac, the built-in voice steps in, so Jano never goes mute.

### Movement
`lib/companion/locomotion.ts` is a small physics model. Jano speeds up and brakes, stops before it turns, and changes gait with speed (walk, trot, gallop). Its legs follow the distance travelled, so its feet don't slide. The model is built in three.js (`Pet3D.tsx`) and loads after the page.

### Booking
Booking is a separate conversation: day → time → name → email → notes → read-back → confirm. Cal.com's calendar runs in an iframe from another site, so Jano can't read it. It uses measured positions (`lib/site/cal-layout.ts`) to point at the right day and time. The booking itself goes through `/api/booking`, which checks every field and lets Cal.com make the final decision.

## Safety

- **Fixed vocabulary.** Model output is checked against a schema on the server, and unknown ids are dropped.
- **Nothing important without you.** Jano taps menu links and the demo button. It books only after a read-back and a spoken "yes". It never signs, pays or deletes.
- **Read-only freight data.** Only read requests exist, and text from records is cleaned before the model sees it, so a record can't smuggle in instructions.
- **Rate limits per visitor:**

| Route | Burst | Per minute |
|---|---|---|
| `/api/companion` | 8 | 30 |
| `/api/booking` | 3 | 3 |
| `/api/stt` | 40 | 150 |
| `/api/tts` | 40 | 160 |

- **Secrets stay on the server**, in `.env.local`, which git ignores.

## Run it

You need Node.js 20 or newer.

```bash
git clone https://github.com/RajAditya7777/Janus.git
cd Janus
npm install
cp .env.example .env.local
npm run lite
```

Open <http://localhost:3100> and click once on the page, because browsers only allow sound after a click.

This works without any keys: rules answer the questions and your Mac's voice does the talking. On Windows or Linux, set `TTS_ENGINE=off` to use the browser's voice.

> **Careful:** the default booking link is the real Janus calendar. Set `NEXT_PUBLIC_CAL_LINK` to your own Cal.com link before testing bookings.

### Optional extras

| To get | Do this |
|---|---|
| Smarter answers | Set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` (any OpenAI-compatible API with tool calling) |
| Whisper and the cloned voice | Install the Colab CLI (`uv tool install google-colab-cli`), set `VOICE_DIR` to a folder with `reference/primary.wav` and its transcript `primary.txt`, then keep `npm run colab` open |
| Instant fixed lines | `npm run voice:save` while the site and Colab are running |
| Live freight numbers | Run the freight-mcp backend and set `FREIGHT_API_URL`; without it Jano shows labelled sample data |

Only clone a voice with the speaker's consent.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run lite` | Production build on port 3100, lightest on memory |
| `npm run colab` | Starts the voice servers on Colab and keeps them alive; Ctrl+C stops them |
| `npm run check:pet` | Runs the companion checks |

## Project structure

```
app/                     Pages and API routes
  api/companion          Question in, speech and steps out
  api/stt, tts, voice    Speech recognition, voice, status
  api/booking            Cal.com booking
  api/freight, pdf       Freight data and invoice reading
components/
  companion/             Engine, 3D pup, movement, voice panel
  site/                  The Janus pages
lib/
  companion/             Registry, journeys, wake word, physics, booking dialogue
  server/                Planner, model client, freight client, rate limits
  site/                  Calendar layout and booking helpers
scripts/
  colab/                 Whisper and F5-TTS servers
  voice/                 Prepares Jano's fixed lines
  check-companion.ts     Automated checks
```

More detail on behaviour, voice troubleshooting and adding pages or journeys: [PET_COMPANION.md](PET_COMPANION.md).

**Built with** Next.js 15, React 19, TypeScript, three.js, Motion, Tailwind CSS, Zod, Whisper large-v3 and F5-TTS.

## Testing

```bash
npm run check:pet   # journeys, registry, wake word, dates, emails, booking answers, physics
npx tsc --noEmit    # types
```

## Limits

- **Colab is for demos.** Free sessions end after a few hours, and new sentences take 2 to 4 seconds. A live product needs a hosted voice service.
- **Rate limits are kept in memory**, so they suit one server. Several servers would need a shared store such as Redis.
- **The calendar layout is measured.** If Cal.com changes its design, the positions need measuring again.
- **Licences.** The F5-TTS weights are non-commercial (CC-BY-NC). The Janus brand assets and fonts are not licensed for reuse.
