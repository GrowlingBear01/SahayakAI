# SahayakAI · सहायक

**A bilingual (Hindi / Hinglish / English) voice-first web assistant that answers directly, reads public websites, plays media inline, and guides form completion with human approval.**

Live app: **[https://sahayakai-frontend-ev6v.onrender.com/](https://sahayakai-frontend-ev6v.onrender.com/)**  
Repository: **[GrowlingBear01/SahayakAI](https://github.com/GrowlingBear01/SahayakAI)**  
Development log & fixes: **[REPORT.md](REPORT.md)**

---

## What SahayakAI does

- **One universal command & voice box (`POST /assist`)** — Understands natural English, Hindi, Hinglish, and typos without rigid keyword lists.
  - Primary model: **`gemini-3.5-flash-lite`** with automatic fallback to `gemini-3.1-flash-lite` → `gemini-3.5-flash` on transient `503`/`429`/timeout.
  - Safe offline fallback when Gemini is unavailable (handles greetings naturally, fetches live weather, and filters public web results for keyword relevance).
- **Direct answers, not link dumps** — Replies clearly in clean numbered lists (`RichText.jsx`), speaks in a natural **female first-person persona** (`main`) while keeping second-person (`aap`) **gender-neutral**.
- **Natural Gemini voice (`POST /tts`)** — Uses **`gemini-2.5-flash-preview-tts`** (`Kore` voice, 24kHz PCM wrapped in WAV) with **1-ahead sentence pipelining** and an in-memory cache (64 entries), falling back to browser `speechSynthesis` only if Gemini TTS fails before the first chunk plays.
- **Live weather (zero API key)** — Fetches real-time temperature, feels-like, humidity, wind, and precipitation directly from **Open-Meteo**.
- **Playable media inline (`media_finder.py`)** — Resolves songs and videos to real YouTube embeds with a clickable thumbnail facade (`MediaPlayer.jsx`) that **auto-plays right after her spoken intro** (in standard browsers like Chrome/Edge/Firefox).
- **Open-web & multi-source scheme reading (`POST /web/search`, `POST /web/read`)** — Searches across official Indian portals (`gov.in`, `nic.in`, `myscheme.gov.in`) and public pages using Gemini Search grounding (with keyword-filtered Wikipedia API fallback) and extracts readable excerpts safely.
- **Universal Guided Form Scanner & Zero-Filler Interview (`POST /forms/scan`, `POST /forms/fill`)**
  - **Scan:** Extracts real `<input>`, `<select>`, `<textarea>` fields, explicit and implicit `<label>` text, types, `required` flags, and dropdown options (skips hidden, submit, password, OTP, CVV, and CSRF fields; falls back to TinyFish for JS-rendered forms).
  - **Interview:** Asks one field at a time with **zero filler words** (*"Let's fill this form. Full name?"* → *"Age?"* → *"State?"*), live ruled checklist (`✓`, `→`, `○`), inline Edit, Skip for optional fields, Back button, and email/number/phone validation.
  - **Fill & Verify:** Instructs TinyFish to **FILL ONLY — never click Submit**, stops cleanly at login/OTP/CAPTCHA, and reports per-field `matched` / `mismatch` / `missing` verification.
- **Demo form workflow with two-step approval (`/tasks`)** — Original milestone pipeline with separate fill and submit approval gates, single-use SQLite-backed tokens, SSE live event streaming (with auto-reconnect), stop cancellation, and authoritative verification.
- **Persistent task history (`GET /tasks`)** — Optional SQLite task persistence via `TASK_DB_PATH` (defaults to in-memory).

---

## Interface — Hallmark `Almanac` Folio

Built with Hallmark’s **`Almanac`** reference-book design system (zero left sidebar, zero chat bubbles, zero drop shadows):

- **Full-width dark Ink Command Band** — Utility controls (`EN` / `हिन्दी` / `Auto`, `Voice on` / `Muted`, `Archive`, `Dark` / `Slate` theme), full-width command strip with `Speak` & `Ask`, and a 4-column horizontal Quick Ledger.
- **Full-width Printed Folio Canvas** — Opens on a structured capability reference table; every answer renders as a horizontal 2-part spread (metadata & sources left, `Hanken Grotesk` headline + `Newsreader` prose right).
- **Palette & Type:** Slate stock (`oklch(84% 0.012 245)`), pale printed sheet (`oklch(93.5% 0.008 245)`), blue-black ink, deep chart magenta (`oklch(45% 0.180 350)`), `Hanken Grotesk` + `Newsreader` + `IBM Plex Mono` (`tabular-nums`) + `Noto Sans Devanagari`.

---

## Architecture & Key Files

```text
SahayakAI/
├── backend/
│   ├── main.py              # FastAPI app, CORS, /health, /status, /tasks, /assist, /tts, /web/*, /forms/*
│   ├── universal_assist.py  # Universal Gemini intent router, Open-Meteo weather, TinyFish fallback
│   ├── universal_web.py     # SSRF-safe public web search & HTML page reader with relevance filtering
│   ├── form_scanner.py      # Universal HTML/TinyFish form scanner, sanitizer & fill-only verification
│   ├── media_finder.py      # YouTube video ID & thumbnail resolver
│   ├── tts.py               # Gemini 2.5 Flash Preview TTS -> WAV with in-memory cache
│   ├── task_store.py        # Thread-safe TaskStore with optional SQLite persistence
│   ├── orchestrator.py      # Two-step approval & SSE orchestration for /tasks flows
│   ├── planner.py           # Structured Gemini planner for configured flows
│   ├── website_search.py    # Grounded Gemini Google Search integration
│   └── agents/              # MockBrowserAgent & TinyFishAgent
├── frontend/
│   └── src/
│       ├── App.jsx                          # Full-width Ink Command Band + Printed Folio UI
│       ├── components/FormInterviewCard.jsx # Zero-filler form interview & Phase 3 fill review
│       ├── components/MediaPlayer.jsx       # YouTube facade player with auto-play after speech
│       ├── components/RichText.jsx          # XSS-safe markdown bold & numbered list formatter
│       ├── components/HistoryDrawer.jsx     # Archive slide-over drawer
│       ├── hooks/useVoice.js                # Gemini TTS with 1-ahead pipelining & Web Speech mic
│       ├── hooks/useAssistant.js            # Task lifecycle, SSE, prefs, and history state
│       └── styles/                          # tokens.css (Almanac), global.css, components.css
├── mock_site/               # Labelled fake demo form server (port 8001) with SQLite tokens
├── render.yaml              # One-click Render Blueprint (backend + frontend)
└── REPORT.md                # Detailed log of 23 difficulties faced and fixes applied
```

---

## API Reference

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness check (`{"ok": true}`) |
| `GET` | `/status` | Non-sensitive runtime status (agent mode, LLM configured, persistence) |
| `GET` | `/flows` | List configured `/tasks` workflows |
| `POST` | `/assist` | Universal intent routing, direct answers, live weather, media, and web/scheme reading |
| `POST` | `/tts` | Gemini TTS (`audio/wav`) synthesis with caching |
| `POST` | `/web/search` | Public web search (Gemini grounding + keyword-filtered Wikipedia fallback) |
| `POST` | `/web/read` | SSRF-safe read-only public webpage excerpt & link extraction |
| `POST` | `/forms/scan` | Extract fillable fields from a public HTML or SPA form URL |
| `POST` | `/forms/fill` | Fill approved fields via TinyFish (**fill-only**, never submits) + verification diff |
| `GET` | `/tasks` | List recent tasks for the Archive drawer |
| `POST` | `/tasks` | Create a guided `/tasks` workflow (`auto`, `demo`, `discovery`, `web`) |
| `GET` | `/tasks/{id}` | Retrieve task snapshot |
| `GET` | `/tasks/{id}/events` | SSE stream of task progress and approval checkpoints |
| `POST` | `/tasks/{id}/answer` | Answer a `needs_info` follow-up |
| `POST` | `/tasks/{id}/approve` | Approve or submit edits for the current approval ID |
| `POST` | `/tasks/{id}/stop` | Stop an active task |

---

## Configuration (`.env`)

Copy `.env.example` to `.env` (never commit `.env`):

```env
TINYFISH_API_KEY=your_tinyfish_key
TINYFISH_BASE_URL=https://agent.tinyfish.ai
BROWSER_AGENT=tinyfish          # or "mock" for local deterministic demo runs
LLM_API_KEY=your_gemini_key
LLM_PROVIDER=gemini
LLM_MODEL=gemini-3.5-flash-lite
TTS_VOICE=Kore                  # optional: Kore, Puck, Charon, Aoede, Fenrir
MOCK_SITE_BASE_URL=             # public HTTPS tunnel URL for port 8001 if using demo form with TinyFish
TASK_DB_PATH=backend/tasks.db   # optional persistent SQLite task store
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

---

## Run Locally

**Terminal 1 — Backend (from repo root):**
```powershell
python -m uvicorn backend.main:app --port 8000 --reload --env-file .env
```

**Terminal 2 — Frontend:**
```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173` in Chrome, Edge, or Firefox (note: VS Code’s built-in browser lacks full media codec support for YouTube embeds).

---

## Testing

```powershell
# Backend (75 tests)
python -m unittest discover -s backend/tests -v

# Mock site & SQLite token tests
python -m unittest discover -s mock_site/tests -v

# Frontend (30 tests + production build)
cd frontend
npm test
npm run build
```

---

## Deployment (Render)

[render.yaml](render.yaml) deploys both services together via a single Render Blueprint:
1. Open [dashboard.render.com/blueprints](https://dashboard.render.com/blueprints) and select **`GrowlingBear01/SahayakAI`**.
2. Provide **`LLM_API_KEY`** and **`TINYFISH_API_KEY`** when prompted.
3. Click **Apply**. Keep `CORS_ORIGINS` on `sahayakai-backend` matched to your live frontend URL.

---

## Safety & Privacy

- **Never** submits real third-party or government forms automatically — `POST /forms/fill` is strictly fill-only and stops at login, OTP, CAPTCHA, or payment.
- **SSRF protection** blocks `localhost`, private/non-global IPs, and non-`http(s)` URLs on all web and form endpoints.
- **Sensitive field filtering** strips `password`, `otp`, `cvv`, `csrf`, `token`, `secret`, `ssn`, and `pin` fields on both scan and fill.
- **Only fake demo data** should be used in the `demo` submission flow.
- API keys stay strictly on the backend and are never exposed to the frontend.
