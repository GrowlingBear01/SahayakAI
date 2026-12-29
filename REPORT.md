# SahayakAI Development Report — Difficulties Faced & Fixes

This file tracks every major technical and product difficulty encountered while rebuilding and upgrading **SahayakAI**, along with the exact root cause and fix applied.

---

## 1. `uvicorn` not recognized on Windows PowerShell
- **Difficulty:** Running `uvicorn backend.main:app --port 8000 --reload` failed with `CommandNotFoundException`.
- **Root Cause:** Python's user Scripts directory was not on PowerShell's `PATH`.
- **Fix:** Use `python -m uvicorn backend.main:app --port 8000 --reload --env-file .env`.

## 2. Frontend UI felt like a simple recolor
- **Difficulty:** First remake changed colors and layout structure, which still looked like a standard two-column card form.
- **Root Cause:** Did not use the installed `interactive-motion-effects` skill recipes.
- **Fix:** Rebuilt the entire frontend from scratch as a dark atmospheric living cockpit using:
  - **WebGL2 `metaball-lava` shader backdrop** (`frontend/src/components/MetaballBackdrop.jsx`) reacting to `idle`, `listening`, `working`, and `approval` states.
  - **Pointer-reactive variable typography (`text-pressure`)** (`frontend/src/components/TextPressure.jsx`) using `Roboto Flex` (`wght` + `wdth` axes).
  - **Unified Spotlight command/voice dock** and **glassmorphic Mission Control** grid.

## 3. DuckDuckGo HTML search returned 0 results
- **Difficulty:** `POST /web/search` returned empty results (`0` items) for live queries like `"PM Kisan official portal"`.
- **Root Cause:** `https://html.duckduckgo.com/html/` responded with HTTP `202` (anti-bot challenge page).
- **Fix:** Removed DuckDuckGo HTML scraping instead of trying to bypass the challenge. Switched `backend/universal_web.py` to sanctioned APIs:
  1. Gemini Google Search grounding (when `LLM_API_KEY` is loaded).
  2. Official Wikipedia public Search API as a zero-key fallback.

## 4. Gemini planning timed out (`ReadTimeout`) and hit `HTTP 429` / `503`
- **Difficulty:** `POST /assist` logged `Universal assist Gemini planning failed: ReadTimeout` and `HTTP 503`.
- **Root Cause:** `.env` defaulted to `LLM_MODEL=gemini-3.8-flash`, which timed out on this key. Probing `v1beta/models` showed `gemini-2.5-flash` and `gemini-2.5-flash-lite` returned `404` (deprecated for new keys), while `gemini-3.5-flash-lite` returned `200 OK` in `1.31s`.
- **Fix:**
  - Updated `.env` and `backend/universal_assist.py` default to **`gemini-3.5-flash-lite`**.
  - Added automatic multi-model fallback chain: `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-3.5-flash`.
  - Added explicit HTTP status + model logging (without leaking API keys).

## 5. `ValidationError` on Gemini JSON output
- **Difficulty:** After switching to `gemini-3.5-flash-lite`, Gemini responded fast (`200 OK`) but `AssistPlan` raised `ValidationError`.
- **Root Cause:** Gemini occasionally returned `null` for optional strings (`title`, `reply`, `query`) or an unenumerated `intent` value.
- **Fix:** Added Pydantic `field_validator` coercion in `backend/universal_assist.py` (`None` → `""`, unknown `intent` → `"answer"`, increased `reply` max length to `4000`).

## 6. Hardcoded word-list routing didn't scale to natural Hinglish
- **Difficulty:** Queries like `"koi ache gane dudho"` missed keyword regexes (`gaana` vs `gane`).
- **Root Cause:** Regex routing cannot handle open-ended Hindi/Hinglish/slang/typos.
- **Fix:** Introduced universal Gemini-powered intent endpoint **`POST /assist`** (`backend/universal_assist.py`) to understand any phrasing in any language, plus TinyFish fallback (`_search_with_tinyfish`) when Gemini & Wikipedia both come up empty.

## 7. Assistant returned links instead of actual answers
- **Difficulty:** Responses told users to *"Open Google"* / *"Search YouTube"* / *"Open Spotify"* instead of telling them the answer directly.
- **Root Cause:** Initial design leaned on link-launcher cards.
- **Fix:** Removed link-launcher strips, updated the system prompt to forbid link-dumping, added live **Open-Meteo** weather fetching (real °C/humidity/wind), added server-side top-page reading for `schemes`/`web_search`, and put the direct answer front-and-center.

## 8. Typing `"hi"` returned a Wikipedia disambiguation page
- **Difficulty:** Simple greeting `"hi"` returned `"Jump to content From Wikipedia... HI may refer to..."`.
- **Root Cause:** When Gemini failed transiently, the offline fallback blindly searched Wikipedia for `"hi"`.
- **Fix:** Added direct conversational handling for greetings/small-talk in `_offline_direct_answer()` and stripped Wikipedia navigation boilerplate in `backend/universal_web.py`.

## 9. Robotic browser voice
- **Difficulty:** Browser `speechSynthesis` sounded robotic, especially in Hindi/Hinglish.
- **Root Cause:** OS default TTS voices.
- **Fix:** Added **`POST /tts`** (`backend/tts.py`) using **`gemini-2.5-flash-preview-tts`** (verified live: `200 OK`, `4.33s`, 24kHz PCM wrapped in a pure-Python RIFF/WAV header, default voice `Kore`), wired into `frontend/src/hooks/useVoice.js` with clean interrupt support and silent browser fallback.

## 10. Gender mismatch in Hindi/Hinglish grammar
- **Difficulty:** With a female voice (`Kore`), replies initially used masculine first-person verbs (`"madad kar sakta hoon"`), and after switching to female, mistakenly addressed the user as female (`"aap sun sakti hain"`).
- **Root Cause:** Imprecise persona rule in `SYSTEM_PROMPT`.
- **Fix:** Clarified in `backend/universal_assist.py` and `frontend/src/utils/messages.js`:
  - **First-person (`main`)** = female (`"kar sakti hoon"`, `"laayi hoon"`, `"bata rahi hoon"`).
  - **Second-person (`aap`)** = gender-neutral (`"aap sun sakte hain"`, `"sun lijiye"`, `"dekhiye"`).

## 11. Wall-of-text answers with raw `**markdown**` asterisks
- **Difficulty:** Numbered song lists rendered as one paragraph with literal `**Kesariya**` stars.
- **Root Cause:** Plain `<p>` rendering of model output.
- **Fix:** Created XSS-safe `frontend/src/components/RichText.jsx` (inline bold + clean numbered card list rows), stripped markdown before TTS speech, and asked Gemini to emit `\n` between items.

## 12. Embedded YouTube player stayed black / didn't play inline
- **Difficulty:** After adding `backend/media_finder.py` (`play_media` intent), the iframe stayed black even after replacing it with a clickable thumbnail facade (`MediaPlayer.jsx`).
- **Root Cause:** **VS Code's built-in browser** lacks the full media codec / embedded playback support required by YouTube (which also explained the `av01` codec warning).
- **Resolution (Confirmed Working):** Plays properly in a normal browser (Chrome/Edge/Firefox). We also kept the **YouTube Facade Player** (`hqdefault.jpg` thumbnail + glowing Play button + `origin` param + **Watch on YouTube** fallback) and re-enabled SahayakAI's short spoken intro on `play_media` turns.

## 13. Gemini TTS voice delay (~4–5s before speech starts)
- **Difficulty:** Voice replies started several seconds after the text appeared on screen.
- **Root Cause:** `POST /assist` completes first (~1.3–2s), and only then does the frontend call `POST /tts`, where Gemini `gemini-2.5-flash-preview-tts` generates the **entire** WAV audio buffer before returning a byte (~4.3s for full paragraphs).
- **Fix:**
  - Trimmed spoken synthesis to the first `400` chars in `backend/tts.py` so audio generates noticeably faster instead of rendering long lists.
  - Added a bounded in-memory TTS cache (`_TTS_CACHE`, 64 entries) so repeated greetings/replies play instantaneously.
  - *Future speed option:* True sub-second voice requires Gemini Live API (bidirectional WebSocket audio streaming).

## 14. DevTools console warnings inside YouTube embed
- **Difficulty:** Console showed `Unrecognized feature: 'web-share'` and `Failed to parse video contentType: video/mp4; codecs=av01.0.13M.08` from YouTube's `base.js`.
- **Root Cause:** `web-share` was listed in the iframe `allow` attribute; the `av01` warning comes from YouTube's player probing AV1 codec support in the browser.
- **Fix:** Removed `web-share` from `frontend/src/components/MediaPlayer.jsx`.

## 15. Gemini Live API (`bidiGenerateContent`) unavailable on current API key
- **Difficulty:** User requested upgrading to Gemini Live API WebSocket streaming for sub-second natural voice.
- **Root Cause:** Probing both `v1beta/models` and `v1alpha/models` with the configured `LLM_API_KEY` returned `0` models supporting `bidiGenerateContent` (Live API).
- **Fix Applied:** Upgraded `frontend/src/hooks/useVoice.js` to **parallel sentence-pipelined TTS playback**:
  - Splits replies into short natural sentences (up to 4 chunks).
  - Fires all `/tts` requests in parallel and starts playing **sentence #1 the instant it arrives** while subsequent sentences finish generating in the background.
  - Keeps `runTokenRef` + `AbortController` so clicking Interrupt/Stop cancels the entire queue cleanly.

## 16. Chunks 2–3 fell back to robotic browser voice after chunk 1 played in Gemini voice
- **Difficulty:** For multi-sentence replies, sentence #1 played in natural Gemini `Kore` voice, then sentences #2–#3 suddenly switched to the robotic browser voice.
- **Root Cause:** Firing 4 parallel `/tts` requests simultaneously tripped Gemini TTS rate limits (`HTTP 429`), and the `catch` handler fell back to `speakBrowserFallback(clean)` for the **entire** reply.
- **Fix Applied:** In `frontend/src/hooks/useVoice.js`:
  - Switched from firing all chunks at once to **strict 1-ahead prefetch** (fetch chunk #1 → start playing → prefetch only chunk #2 while #1 plays).
  - Added a single `450ms` retry on transient chunk failure.
  - Only fall back to browser voice if **zero** Gemini chunks played (never interrupt natural Gemini voice midway with robotic browser speech).

## 17. Irrelevant Wikipedia fallback results (e.g. GATE shown for UPSC query)
- **Difficulty:** Asking `"UPsc ka form kab bhar sakte ahi"` displayed the Wikipedia article for **GATE** (`Graduate Aptitude Test in Engineering`) inside the results card.
- **Root Cause:** `_search_via_wikipedia()` returned Wikipedia's fuzzy matches directly with no relevance check against the user's actual topic keywords.
- **Fix Applied:** Added `_query_keywords()` and `_filter_relevant_results()` in `backend/universal_web.py` (ignoring common English/Hinglish filler words, weighting title matches higher, and dropping results with zero keyword overlap).

## 18. Final UI remake — Clean Editorial × Minimal Chat (Light + Dark)
- **Difficulty:** User disliked the heavy dark WebGL shader cockpit and wanted a cleaner combination of ChatGPT/Perplexity-style chat + crisp Light Editorial design.
- **Fix Applied:** Rebuilt the UI from scratch in `frontend/index.html`, `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`, `frontend/src/styles/components.css`, and `frontend/src/App.jsx`:
  - **Light Editorial default** (`#faf9f7` warm paper, `Instrument Serif` display greeting, deep teal `#0f6a5e` accent) + **Obsidian Dark toggle** persisted in `localStorage`.
  - **Collapsible left sidebar** with `+ New chat`, recent history list, `EN` / `हिन्दी` / `Auto` switch, Voice on/Muted toggle, theme toggle, and live backend status dot.
  - **True multi-turn centered chat thread** (`780px` reading measure) integrating `<RichText />`, `<MediaPlayer />` (auto-play after speech), source pills, inline page reader, `TaskProgress`, `ApprovalCard`, `WebsiteChoiceCard`, `LiveBrowserView`, and `ResultCard`.
  - **Floating bottom-pinned input dock** with Mic, Interrupt speech, Stop task, and Send controls.

## 19. Unique Identity Redesign — Khadi Broadsheet & Voice Desk
- **Difficulty:** Previous ChatGPT/Perplexity-style left-sidebar + centered chat bubbles looked like a copy of existing AI apps.
- **Fix Applied:** Rebuilt the entire interface into a distinctive **Indian Civic Broadsheet & Voice Desk** (`tokens.css`, `global.css`, `components.css`, `App.jsx`):
  - **No left sidebar, no bottom floating pill, no gray chat bubbles.**
  - **Single-row ruled top masthead** (`SahayakAI · सहायक`) with status stamp (`TINYFISH · LIVE`), `EN` / `हिन्दी` / `AUTO`, `Voice ON/Muted`, `Archive` drawer, and **`Khadi` / `Nocturne` theme switch**.
  - **Sticky left Voice Desk instrument** with an animated concentric **Ink Dial** emblem, ruled textarea, `Ask desk` / `Speak` controls, and numbered Quick Index (`01`–`04`).
  - **Right Broadsheet Canvas** where every answer renders as a clean numbered **`DISPATCH #01`** editorial card with vermilion/forest/marigold stamps, `Instrument Serif` headline, `<RichText />`, inline `<MediaPlayer />` (auto-plays after speech), and source pills.
  - **Signature Palette:** Warm Khadi paper (`#f3efe6`), deep charcoal ink (`#181615`), **Vermilion / Sindoor (`#c2412d`)**, **Forest stamp green (`#1e5641`)**, and **Marigold (`#a35e00`)** — plus **Nocturne** dark mode (`#11100f`).

## 20. Universal Guided Form Scanner & Zero-Filler Interview (Phase 1 + 2)
- **Feature:** Built the universal form workflow requested by the user:
  - **Scan (`POST /forms/scan`, `backend/form_scanner.py`):** Safely inspects any public form URL (fast HTML parser with label binding, `<select>` options, required flags, skipping hidden/submit/password fields; TinyFish fallback for JS-rendered SPA forms; SSRF-protected).
  - **Zero-Filler One-by-One Interview (`frontend/src/components/FormInterviewCard.jsx`):**
    - Field 1: *"Let's fill this form. `<Label>`?"*
    - Field 2+: Just **`"<Label>?"`** — crisp, fast, zero repetition.
    - Live ruled checklist (`✓`, `→`, `○`) with inline Edit, Skip for optional fields, and direct Voice Desk reply routing.
    - Marigold Review & Sign-Off Slip once complete (Copy filled details, Open form page, safety warning against auto-submitting third-party sites without manual check).
  - Accessible via **`form <url>` / `scan <url>`** in the desk box OR the **Scan form** button on any search result.

## 21. Phase 3 Universal Form Filling + Edge-Case Hardening
- **Feature:** Completed Phase 3 (`POST /forms/fill`, `fill_form_with_tinyfish()` in `backend/form_scanner.py`) with strict **FILL ONLY — DO NOT SUBMIT** rules, per-field verification diff (`matched` / `mismatch` / `missing`), `needs_human` handoff for CAPTCHA/OTP/login, and live browser `streaming_url` display.
- **Edge Cases Fixed:**
  - Implicit wrapped `<label>City <input /></label>` parsing (without requiring `for` attribute).
  - Content-type guard rejecting non-HTML responses (PDFs/images) during form scan.
  - Sensitive key filtering (`password`, `otp`, `cvv`, `csrf`, `token`, `secret`, `ssn`, `pin`) on both scan and fill.
  - `sanitize_fill_values()` dropping `__skipped__` and blank values before calling TinyFish.
  - DNS/IP public-host validation (`_ensure_resolved_host_is_public`).
  - Inline validation (`email`, `number`, `tel`, required fields) and **`Back`** button in `FormInterviewCard.jsx`.
  - Editing any field resets stale `fillResult` so the user always sees fresh verification status.
- **Tests:** Added 6 edge-case tests in `backend/tests/test_form_scanner.py`.

## 22. Hallmark `Almanac` Theme Applied (Authentic Anti-AI-Slop Design)
- **Difficulty:** User asked to use the installed **Hallmark** design skill properly to replace generic AI-looking UI patterns.
- **Note:** Running Hallmark's Node scripts (`theme.mjs`) directly hit sandbox `EPERM` outside the workspace, so per Hallmark's documented fallback, **`Almanac`** was selected directly from `references/themes/index.json` and implemented strictly from `references/themes/almanac.md`.
- **What Changed:**
  - **Tokens (`frontend/src/styles/tokens.css`):** Hallmark stamp header, cool slate stock (`oklch(84% 0.012 245)`), pale printed sheet (`oklch(93.5% 0.008 245)`), blue-black ink (`oklch(16% 0.020 245)`), and one deep chart magenta (`oklch(45% 0.180 350)`) kept under 5% of the screen. Plus matching **Dark** mode.
  - **Typography (`frontend/index.html`, `global.css`):** `Hanken Grotesk` (heads), `Newsreader` (prose & sentence-case labels), and `IBM Plex Mono` (`tabular-nums` numerals only) with `Noto Sans Devanagari`.
  - **Surfaces (`components.css`):** Square corners (`0px`) on all surfaces, `2px` max on controls, zero drop shadows, two rule weights (`1px` hairline + `2px` firm rule), no decorative dots or animations.
  - **Floor Compliance (`App.jsx`):** Sentence-case labels everywhere (removed tracked uppercase eyebrows and middle-dot strings).

## 23. Full Structural Remake — Ink Command Band + Horizontal Almanac Folio
- **Difficulty:** Previous edit kept the 2-column left-rail layout and only swapped colors/fonts.
- **Fix Applied:** Replaced the entire spatial geometry from scratch (`components.css`, `App.jsx`):
  - **Removed** left sidebar, sticky left rail, chat bubbles, and bottom floating bar.
  - **Band 1 (Full-width Ink Command Band):** Utility bar (`SahayakAI`, status, `EN`/`हिन्दी`/`Auto`, `Voice on`, `Archive`, `Dark`/`Slate`), full-width inline command input + `Speak` / `Ask` buttons, and horizontal 4-column ruled quick ledger.
  - **Band 2 (Full-width Printed Folio):** Opens on a real structured **Almanac reference table** (`No. | Capability | How it runs | Approval | Steps | Run`). Every answer renders as a **horizontal 2-part printed spread** (240px left metadata & sources column + fluid right reading column).
  - **Band 3 (Thin Bottom Status Rule):** Quiet single-line runtime readout.

---
*Last updated: 2026-12-30*
