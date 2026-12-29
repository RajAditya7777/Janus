# Jano: a 3D voice guide that lives on your website

![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-3D-000000?logo=threedotjs&logoColor=white)
![Whisper](https://img.shields.io/badge/Speech-Whisper%20large--v3-412991)
![F5-TTS](https://img.shields.io/badge/Voice-F5--TTS-FF6F00)

![Jano walks to a menu link, taps it and explains the page](docs/media/jano.webp)

**Say "Okay Jano, take me to the integrations page."** A small 3D husky walks across the screen, taps the link, and tells you out loud what the page is about. Ask a question and it answers. Say "book me a demo" and it takes you through the calendar by voice.

This repo is a rebuild of the [Janus](https://janus.solutions) marketing site ("The Financial OS for Global Freight") with Jano on top.

### [▶ Watch the video, with sound (1:36)](docs/media/jano-demo.mp4)

| Explaining | Happy | Guiding |
|---|---|---|
| ![Jano explaining Janus](docs/media/jano-explaining.jpg) | ![Jano with heart eyes](docs/media/jano-happy.jpg) | ![Jano pointing at a step of the order-to-cash flow](docs/media/jano-guiding.jpg) |

> **About this project.** This is an independent concept, not an official Janus product. Jano speaks in an **AI-cloned voice**, used with the speaker's permission. The Janus name, brand, copy, images and fonts belong to their owners.

## Contents

- [Why Jano](#why-jano)
- [What Jano can do](#what-jano-can-do)
- [What you can say](#what-you-can-say)
- [System design](#system-design)
- [How one spoken command works](#how-one-spoken-command-works)
- [The parts in detail](#the-parts-in-detail)
- [Safety and privacy](#safety-and-privacy)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Limits](#limits)
- [Licences and credits](#licences-and-credits)

## Why Jano

A product site for something as complex as freight finance asks a lot of a visitor: read several pages, work out what matters, then find the demo form. A chat box answers in text, off to one side of the page.

Jano works on the page itself. It walks to the thing it is talking about, highlights it, explains it out loud, and stays with the visitor until the demo is booked.

## What Jano can do

### Talk and listen
- **Hands-free wake word.** "Okay Jano", "Hey Jano" or "Hello Jano" works anywhere on the site after your first click.
- **Interruptions.** Say "Okay Jano" while it is talking. It stops, listens, and pauses the tour it was giving.
- **Push to talk.** Click the pup, or press <kbd>⌥</kbd> <kbd>Space</kbd>.
- **Voice and text together.** A speech bubble reveals the words in step with the audio.

### Guide you around the site
- **Go to any page.** Jano walks to the menu link, taps it, and sums up the new page in a sentence or two.
- **Give tours.** It has walkthroughs of the Home, Platform, Integrations, Doctrine and Investors pages, of each of the three products, and of the whole order-to-cash flow.
- **Answer questions** about Janus from a fixed set of facts and the page you are looking at. If the site doesn't publish something, such as prices, Jano says so.
- **Help with a form.** It goes through the custom development form box by box and can fill in your name and email after you agree. You press Submit.

### Book a demo by voice
- Asks for the day, time, name, email and notes, one at a time, using the calendar's real free times.
- Understands everyday speech, such as "6th of November at 11", "priya dot shah at gmail dot com", or a name spelled letter by letter.
- Lets you change your mind ("a different day") or click in the calendar yourself.
- Reads everything back and books only after a clear "yes".

### Work with freight data
- **Your numbers.** Unpaid invoices, shipments that cost more than planned, shipment counts and simulated financing offers, from an optional read-only backend. Without the backend, the cards are labelled "Sample data".
- **Invoice audit.** Upload an invoice PDF. Jano reads it, checks that the lines add up to the total, compares it with the amount on file, and tells you about any gap.

### Behave like a real pup

| Situation | What Jano does |
|---|---|
| Page opens | Walks in from the edge, sits, raises a paw and says hello |
| Moving | Walks, trots or gallops; brakes and turns before changing direction |
| You move the cursor | Follows it with its eyes and head, and gets excited when it comes close |
| You hover over it | Heart eyes, a wiggle, a hop, a wave or a spin |
| You click things on the page | Reacts to the demo buttons, product tabs and feature cards |
| Nothing is happening | Wanders, sniffs, chases its tail, stretches, scratches, sits or lies down |
| About 20 seconds alone | Falls asleep, and wakes when you come back |

If a visitor's system asks for reduced motion, the wandering and tricks are switched off.

## What you can say

Start with "Okay Jano", then:

| You say | Jano does |
|---|---|
| "What does Janus do?" | Answers in a few sentences |
| "Take me to the investors page" | Walks to the link, taps it, sums up the page |
| "Explain the platform page" | Full tour of that page |
| "How does Janus work?" | Walks through the order-to-cash flow |
| "Who is behind Janus?" | Tours the Doctrine page, ending with the founders |
| "What are the fees?" | Explains that prices aren't published and offers a demo |
| "Where am I losing money?" | Shows shipments that cost more than planned |
| "Who owes me?" | Lists open invoices |
| "Help me fill the custom form" | Goes through the form box by box |
| "Book a demo for Friday at 11" | Starts the voice booking |

**During a tour:** "next", "back", "repeat", "start over", "explain", "continue", "stop". **Voice:** "mute" and "unmute".

## System design

```mermaid
flowchart TB
  subgraph browser [Browser]
    Mic["Microphone<br/>voice detection + wake word"] --> Engine["Companion engine<br/>state machine"]
    Engine --> Pet["Guide + 3D pup<br/>walk, highlight, tap"]
  end

  subgraph server [Next.js server]
    STT["/api/stt"]
    Companion["/api/companion<br/>rules first, then the model"]
    TTS["/api/tts"]
    Booking["/api/booking"]
    Companion --> Audit["Schema + registry audit"]
  end

  subgraph outside [Outside services]
    Whisper["Whisper large-v3<br/>Colab GPU"]
    Model["Language model<br/>OpenAI-compatible"]
    F5["F5-TTS voice clone<br/>Colab GPU"]
    Cal["Cal.com"]
  end

  Mic -- audio --> STT --> Whisper
  Engine -- question --> Companion
  Companion -- open questions --> Model
  Audit -- speech + safe steps --> Engine
  Engine -- line to say --> TTS --> F5
  Engine -- after a spoken yes --> Booking --> Cal
```

Two smaller routes are left out of the picture: `/api/freight` reads numbers from an optional freight backend, and `/api/pdf` audits an uploaded invoice.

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
`lib/companion/registry.ts` lists every page and element Jano may refer to: 8 pages and 109 elements. Each one matches a `data-companion="…"` attribute in the page. A check fails if the two ever get out of sync.

### Planner
`/api/companion` sends each request down one of two paths:

| Path | Used for | Where |
|---|---|---|
| **Rules** | Clear requests, hand-written answers, and every model failure | `lib/server/llm/rules.ts` |
| **Model** | Open questions, with a strict reply format | `lib/server/llm/orchestrator.ts` |

Both return the same reply: what to say, plus an optional journey. The 13 journeys are written by hand in `lib/companion/workflows.ts`, from a few step types such as `navigate_to_page`, `point` and `request_input`. For a question about the current page, the model may also build a short walk of its own, using only registered elements.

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

## Safety and privacy

- **Fixed vocabulary.** Model output is checked against a schema on the server, and unknown ids are dropped. The browser checks each step again before running it.
- **Nothing important without you.** Jano taps only menu links, the menu button and the demo button. It books only after a read-back and a spoken "yes". It never signs, pays or deletes.
- **Read-only freight data.** Only read requests exist, and text from records is cleaned before the model sees it, so a record can't smuggle in instructions.
- **Documents aren't kept.** An uploaded invoice is read in memory and not stored. If a language model is configured, the invoice text is sent to it.
- **Personal details aren't saved to disk.** Voice lines containing a visitor's name or email are left out of the voice cache.
- **Secrets stay on the server**, in `.env.local`, which git ignores.
- **Rate limits per visitor:**

| Route | Burst | Per minute |
|---|---|---|
| `/api/companion` | 8 | 30 |
| `/api/booking` | 3 | 3 |
| `/api/pdf` | 4 | 10 |
| `/api/freight` | 12 | 60 |
| `/api/stt` | 40 | 150 |
| `/api/tts` | 40 | 160 |

## Getting started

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

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run lite` | Production build on port 3100, lightest on memory |
| `npm run colab` | Starts the voice servers on Colab and keeps them alive; Ctrl+C stops them |
| `npm run voice:save` | Saves Jano's fixed lines to disk so they play instantly (needs the site and Colab running) |
| `npm run stt:stop` | Stops the Colab session |
| `npm run check:pet` | Runs the companion checks |
| `npm run lint` | Runs ESLint |

### Add the cloned voice

1. Record a short, clean clip of a speaker who has given consent, and write down exactly what is said. Put both in one folder, with a `voice.json` that points to them:

   ```json
   {
     "primary_reference": {
       "audio": "reference/primary.wav",
       "text": "reference/primary.txt"
     }
   }
   ```

2. Install the Colab CLI: `uv tool install google-colab-cli`.
3. Start the servers and leave the terminal open: `VOICE_DIR=/path/to/voice npm run colab`.
4. The first time, restart the site so it switches to the cloned voice. After that, it picks up new server addresses by itself.

## Configuration

All settings live in `.env.local`. Everything is optional.

| Setting | Purpose |
|---|---|
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | Smarter answers from any OpenAI-compatible API with tool calling |
| `TTS_ENGINE` | `say` (Mac voice), `clone` (cloned voice), `provider` (a speech API) or `off` (browser voice) |
| `VOICE_CLONE_URL`, `VOICE_CLONE_TOKEN` | Cloned-voice server; filled in by the Colab scripts |
| `VOICE_BASE_URL`, `VOICE_API_KEY`, `STT_MODEL` | Speech recognition server |
| `FREIGHT_API_URL` | Freight backend for live numbers |
| `NEXT_PUBLIC_CAL_LINK` | Cal.com event used for bookings |
| `NEXT_PUBLIC_VOICE_LOCALE` | Speech locale, `en-IN` in the example file |

See [.env.example](.env.example) for the defaults.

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

## Testing

```bash
npm run check:pet   # journeys, registry, wake word, dates, emails, booking answers, physics
npx tsc --noEmit    # types
npm run lint        # code style
```

The companion checks run in about a second and need no server or keys.

## Limits

- **Colab is for demos.** Free sessions end after a few hours, and new sentences take 2 to 4 seconds. A live product needs a hosted voice service.
- **Rate limits are kept in memory**, so they suit one server. Several servers would need a shared store such as Redis.
- **The calendar layout is measured.** If Cal.com changes its design, the positions need measuring again.
- **Invoice audits need text PDFs.** Scanned images aren't read.

## Licences and credits

- **Built with** Next.js, React, TypeScript, three.js, Motion, Tailwind CSS, Zod, Whisper large-v3, F5-TTS and Cal.com.
- **Voice model:** the F5-TTS weights are for non-commercial use only (CC-BY-NC).
- **Janus brand:** the name, copy, images and fonts are not licensed for reuse.
- **Voices:** only clone a voice with the speaker's consent, and tell listeners it is AI.
