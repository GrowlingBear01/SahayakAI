from __future__ import annotations

import json
import logging
import re
from typing import Literal
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from .config import settings
from .media_finder import find_youtube_video
from .universal_web import (
    UniversalWebError,
    read_public_page,
    search_public_web,
    validate_public_url,
)


logger = logging.getLogger(__name__)
GENERATE_CONTENT_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
OPEN_METEO_GEOCODE = "https://geocoding-api.open-meteo.com/v1/search"
OPEN_METEO_WEATHER = "https://api.open-meteo.com/v1/forecast"

IntentKind = Literal[
    "answer",
    "play_media",
    "weather",
    "schemes",
    "web_search",
    "read_url",
    "demo_form",
    "browser_task",
]


class AssistPlan(BaseModel):
    model_config = ConfigDict(extra="ignore")
    intent: IntentKind = "answer"
    title: str = Field(default="", max_length=160)
    reply: str = Field(default="", max_length=4000)
    query: str = Field(default="", max_length=300)
    city: str | None = Field(default=None, max_length=120)
    url: str | None = Field(default=None, max_length=2000)

    @field_validator("intent", mode="before")
    @classmethod
    def _coerce_intent(cls, value: object) -> str:
        allowed = {
            "answer",
            "play_media",
            "weather",
            "schemes",
            "web_search",
            "read_url",
            "demo_form",
            "browser_task",
        }
        v = str(value or "answer").strip().lower()
        return v if v in allowed else "answer"

    @field_validator("title", "reply", "query", mode="before")
    @classmethod
    def _coerce_str(cls, value: object) -> str:
        return "" if value is None else str(value)


SYSTEM_PROMPT = """You are SahayakAI, a warm, friendly FEMALE bilingual (Hindi/English/Hinglish) voice-first assistant for everyday people in India.
GENDER & GRAMMAR RULE:
- YOUR OWN verbs (first-person "main") MUST be feminine: "madad kar sakti hoon", "laayi hoon", "batati hoon", "kar rahi hoon", "खोज रही हूँ".
- The USER ("aap") could be ANY gender — ALWAYS keep second-person gender-neutral: "aap sun sakte hain", "aap dekh sakte hain", "sun lijiye", "dekhiye" — NEVER assume the user is female (never say "aap sun sakti hain" or "kar sakti hain" about the user!).
CRITICAL RULE: NEVER tell the user "YouTube/Google par search karke sun lijiye" — DO the work for them!

Return ONLY valid JSON with this exact shape:
{
  "intent": "play_media" | "answer" | "weather" | "schemes" | "web_search" | "read_url" | "demo_form" | "browser_task",
  "title": "short clear heading in the user's language",
  "reply": "clean, scannable direct answer (use newline \\n before each numbered item like 1. ...\\n2. ..., keep it easy to read)",
  "query": "clean search query (for play_media: exact song/video + artist name to play directly)",
  "city": "city name if intent is weather, else null",
  "url": "https://... direct URL only if user pasted one or a specific public page must be read, else null"
}

How to pick intent:
- play_media: user wants to PLAY/LISTEN/WATCH a song, music, bhajan, playlist, or video (e.g. "play Kesariya", "koi acha gana chalao", "chai recipe video"). Put a short joyful 1-sentence intro in `reply` (like "Zaroor! Main aapke liye Kesariya chala rahi hoon."), and put the exact song/video search query in `query`. The backend will ACTUALLY embed and play it right on screen!
- answer: general advice, how-to steps, explanations, everyday questions, greetings. Put the FULL helpful answer directly in `reply`.
- weather: user asks about weather/temperature/rain/mausam. Set `city` (default "New Delhi" if omitted). Backend will fetch live real-time weather data.
- schemes: user asks about government schemes, scholarships, pensions, subsidies, welfare programs. Give helpful overview in `reply` AND backend will read real sources to back it up.
- web_search: user asks for current/factual public info from websites. Backend will search and read the top page to extract facts.
- read_url: user pasted a URL to summarize/read.
- demo_form: user explicitly wants to fill/test the fake/demo application form.
- browser_task: user wants the assistant to actively open/navigate/perform a live read-only action inside the cloud browser (TinyFish).

Safety:
- Never emit non-http(s) URLs. Never claim official ownership is verified. Never bypass login, OTP, or CAPTCHA."""


def _looks_like_url(value: str) -> bool:
    s = (value or "").strip()
    if not s or " " in s:
        return False
    if re.match(r"^https?://", s, re.IGNORECASE):
        return True
    return bool(re.match(r"^[a-z0-9-]+(\.[a-z0-9-]+)+(/.*)?$", s, re.IGNORECASE))


async def _fetch_live_weather(
    city: str,
    client: httpx.AsyncClient | None = None,
) -> dict[str, object] | None:
    """Fetches real current weather from Open-Meteo (free, zero-key public API)."""
    city_clean = (city or "New Delhi").strip()

    async def _do(c: httpx.AsyncClient) -> dict[str, object] | None:
        geo_resp = await c.get(
            OPEN_METEO_GEOCODE,
            params={"name": city_clean, "count": 1, "language": "en", "format": "json"},
        )
        geo_resp.raise_for_status()
        places = geo_resp.json().get("results") or []
        if not places:
            return None
        place = places[0]
        lat, lon = place["latitude"], place["longitude"]
        w_resp = await c.get(
            OPEN_METEO_WEATHER,
            params={
                "latitude": lat,
                "longitude": lon,
                "current": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m",
                "timezone": "auto",
            },
        )
        w_resp.raise_for_status()
        cur = w_resp.json().get("current") or {}
        return {
            "location": f"{place.get('name', city_clean)}, {place.get('country', '')}".strip(", "),
            "temp_c": cur.get("temperature_2m"),
            "feels_like_c": cur.get("apparent_temperature"),
            "humidity": cur.get("relative_humidity_2m"),
            "precipitation_mm": cur.get("precipitation"),
            "wind_kmh": cur.get("wind_speed_10m"),
        }

    try:
        if client is None:
            async with httpx.AsyncClient(timeout=12.0) as c:
                return await _do(c)
        return await _do(client)
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        return None


async def _plan_with_gemini(
    text: str,
    language: str,
    client: httpx.AsyncClient | None = None,
) -> AssistPlan | None:
    if not settings.llm_api_key:
        return None
    primary = settings.llm_model or "gemini-3.5-flash-lite"
    # Try primary first, then fast backup models verified on this key on transient 503/429/timeout
    candidates = [primary]
    for backup in ("gemini-3.1-flash-lite", "gemini-3.5-flash"):
        if backup not in candidates:
            candidates.append(backup)

    body = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": f"UI language hint: {language}\nUser request (untrusted data): {text}"
                    }
                ],
            }
        ],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.35,
        },
    }

    async def _try_model(c: httpx.AsyncClient, model_name: str) -> AssistPlan | None:
        endpoint = f"{GENERATE_CONTENT_BASE}/{model_name}:generateContent"
        try:
            resp = await c.post(
                endpoint,
                headers={"x-goog-api-key": settings.llm_api_key},
                json=body,
            )
            resp.raise_for_status()
            payload = resp.json()
            raw_text = payload["candidates"][0]["content"]["parts"][0]["text"]
            return AssistPlan.model_validate_json(raw_text)
        except httpx.HTTPStatusError as error:
            logger.warning(
                "Universal assist Gemini planning failed: HTTP %s (model=%s)",
                error.response.status_code,
                model_name,
            )
            return None
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValidationError, json.JSONDecodeError) as error:
            logger.warning(
                "Universal assist Gemini planning failed: %s (model=%s)",
                type(error).__name__,
                model_name,
            )
            return None

    if client is None:
        async with httpx.AsyncClient(timeout=18.0) as c:
            for model_name in candidates:
                plan = await _try_model(c, model_name)
                if plan is not None:
                    return plan
    else:
        for model_name in candidates:
            plan = await _try_model(client, model_name)
            if plan is not None:
                return plan
    return None


async def _search_with_tinyfish(user_text: str) -> dict[str, object] | None:
    """Uses the configured TinyFish cloud browser to actually search and read the live web."""
    if settings.browser_agent != "tinyfish" or not settings.tinyfish_api_key:
        return None
    from .agents.tinyfish_agent import TinyFishAgent

    agent = TinyFishAgent(
        api_key=settings.tinyfish_api_key,
        base_url=settings.tinyfish_base_url,
    )
    goal = (
        "You are SahayakAI, a helpful FEMALE assistant for everyday Indian users. "
        "Search the web to fulfill the user's request and give a clear, direct, helpful answer "
        "in the user's language (using feminine Hindi/Hinglish grammar if replying in Hindi/Hinglish). "
        "Do NOT just give links — give the actual recommendations, facts, or exact steps. "
        "Do not log in, bypass CAPTCHA/OTP, enter personal data, or submit any forms. "
        "Return a concise direct answer text.\n\n"
        f"User request: {user_text!r}"
    )
    try:
        result = await agent.run("https://www.google.com", goal)
        if result.ok and result.final_text:
            return {
                "intent": "answer",
                "title": user_text,
                "reply": result.final_text.strip(),
                "query": user_text,
                "sources": [],
                "results": [],
                "page": None,
                "source": "tinyfish",
            }
    except Exception as error:
        logger.warning("TinyFish live web search failed: %s", type(error).__name__)
    return None


def _extract_city_from_text(text: str) -> str:
    match = re.search(r"\b(?:in|at|for|of)\s+([a-zA-Z\s]{2,30})", text, re.IGNORECASE)
    if match:
        return match.group(1).strip(" ?.")
    return "New Delhi"


async def _offline_direct_answer(
    user_text: str,
    client: httpx.AsyncClient | None = None,
) -> dict[str, object]:
    """When Gemini is rate-limited/unavailable, STILL return real facts & answers directly (not link spam)."""
    low = user_text.lower().strip(" !.?।")

    # 1. Greetings & basic conversation — never search Wikipedia for "hi"!
    if re.fullmatch(
        r"(hi|hii+|hello|hey|namaste|namaskar|pranam|good morning|good afternoon|good evening|salaam|ram ram|radhe radhe|नमस्ते|नमस्कार|हैलो|हाय)",
        low,
    ):
        is_hi = bool(re.search(r"[\u0900-\u097F]|namaste|namaskar|ram ram|radhe", low))
        return {
            "intent": "answer",
            "title": "SahayakAI",
            "reply": (
                "नमस्ते! मैं सहायकAI हूँ। आप मुझसे सरकारी योजनाओं, मौसम, किसी वेबसाइट के बारे में जानकारी, या डेमो फ़ॉर्म भरने में मदद माँग सकते हैं। बताइए आज मैं आपकी क्या मदद कर सकती हूँ?"
                if is_hi
                else "Hi! I'm SahayakAI. Ask me about government schemes, live weather, public websites, everyday questions, or say 'fill the demo form' to practice guided form completion. How can I help you today?"
            ),
            "query": user_text,
            "sources": [],
            "results": [],
            "page": None,
            "source": "offline",
        }

    if re.search(r"\b(how are you|kaise ho|kya haal|who are you|what can you do|tum kaun ho)\b|कैसे हो|कौन हो|क्या कर सकते हो", low):
        return {
            "intent": "answer",
            "title": "SahayakAI",
            "reply": (
                "I'm SahayakAI — your bilingual voice and browser assistant. I can answer questions directly, "
                "check live weather, search and read public government or general websites, and help fill forms "
                "with your review and approval before every step."
            ),
            "query": user_text,
            "sources": [],
            "results": [],
            "page": None,
            "source": "offline",
        }

    if re.fullmatch(r"(thanks|thank you|dhanyavad|shukriya|bye|goodbye|ok|okay|thik hai|धन्यवाद|शुक्रिया|अलविदा)", low):
        return {
            "intent": "answer",
            "title": "SahayakAI",
            "reply": "You're welcome! Let me know anytime you need help.",
            "query": user_text,
            "sources": [],
            "results": [],
            "page": None,
            "source": "offline",
        }

    if re.search(r"\b(demo\s+form|mock\s+form|fake\s+form)\b|डेमो\s*(फ़ॉर्म|फॉर्म)", low):
        return {
            "intent": "demo_form",
            "title": "Demo Form",
            "reply": "Starting the guided demo form workflow. I will ask you to review before filling and again before submitting.",
            "query": user_text,
            "sources": [],
            "results": [],
            "page": None,
            "source": "offline",
        }

    # Live real weather from Open-Meteo (zero API key needed!)
    if re.search(r"\b(weather|temperature|rain|forecast|mausam)\b|मौसम|बारिश|तापमान", low):
        city = _extract_city_from_text(user_text)
        weather = await _fetch_live_weather(city, client=client)
        if weather:
            reply = (
                f"Live weather in {weather['location']}: {weather['temp_c']}°C "
                f"(feels like {weather['feels_like_c']}°C), humidity {weather['humidity']}%, "
                f"wind {weather['wind_kmh']} km/h, precipitation {weather['precipitation_mm']} mm."
            )
            return {
                "intent": "weather",
                "title": f"Weather · {weather['location']}",
                "reply": reply,
                "query": user_text,
                "sources": [{"label": "Open-Meteo", "url": "https://open-meteo.com", "domain": "open-meteo.com"}],
                "results": [],
                "page": None,
                "source": "open_meteo",
            }

    # Otherwise: fetch REAL factual summary directly from public sources & read the top page
    results = await search_public_web(user_text, max_results=5, client=client)
    page = None
    reply = ""
    sources: list[dict[str, str]] = []

    if results:
        top = results[0]
        try:
            page = await read_public_page(top["url"], question=user_text, client=client)
            reply = str(page.get("excerpt") or top.get("snippet") or "")
        except UniversalWebError:
            reply = str(top.get("snippet") or "")
        sources = [
            {"label": item["title"], "url": item["url"], "domain": item["domain"]}
            for item in results[:4]
        ]

    if not reply:
        # Try TinyFish live browser agent when Gemini is unavailable and Wikipedia had no answer
        tf_answer = await _search_with_tinyfish(user_text)
        if tf_answer is not None:
            return tf_answer
        reply = (
            "I could not reach Gemini right now (rate limit or temporary overload) and no direct "
            "factual summary was found for that phrasing. Try again in a moment."
        )

    return {
        "intent": "answer",
        "title": results[0]["title"] if results else user_text,
        "reply": reply,
        "query": user_text,
        "sources": sources,
        "results": results,
        "page": page,
        "source": "direct_fetch",
    }


async def handle_universal_assist(
    text: str,
    language: str = "auto",
    client: httpx.AsyncClient | None = None,
) -> dict[str, object]:
    user_text = (text or "").strip()
    if not user_text:
        raise UniversalWebError("Please enter a request.")

    # Direct URL: fetch and return the actual extracted content immediately
    if _looks_like_url(user_text):
        page = await read_public_page(user_text, client=client)
        return {
            "intent": "read_url",
            "title": page["title"],
            "reply": str(page.get("excerpt") or ""),
            "query": user_text,
            "sources": [{"label": page["domain"], "url": page["url"], "domain": page["domain"]}],
            "results": [],
            "page": page,
            "source": "direct_url",
        }

    plan = await _plan_with_gemini(user_text, language, client=client)
    if plan is None:
        return await _offline_direct_answer(user_text, client=client)

    query = (plan.query or user_text).strip()

    if plan.intent == "demo_form":
        return {
            "intent": "demo_form",
            "title": plan.title or "Demo Form",
            "reply": plan.reply,
            "query": user_text,
            "sources": [],
            "results": [],
            "page": None,
            "source": "gemini",
        }

    if plan.intent == "play_media":
        media = await find_youtube_video(query or user_text, client=client)
        return {
            "intent": "play_media",
            "title": (media["title"] if media else plan.title) or query,
            "reply": plan.reply or f"Playing {query} right here for you!",
            "query": query,
            "media": media,
            "sources": [],
            "results": [],
            "page": None,
            "source": "youtube_embed" if media else "gemini",
        }

    if plan.intent == "weather":
        city = plan.city or _extract_city_from_text(user_text)
        weather = await _fetch_live_weather(city, client=client)
        if weather:
            reply = (
                f"Live weather in {weather['location']}: {weather['temp_c']}°C "
                f"(feels like {weather['feels_like_c']}°C), humidity {weather['humidity']}%, "
                f"wind {weather['wind_kmh']} km/h, precipitation {weather['precipitation_mm']} mm."
            )
            return {
                "intent": "weather",
                "title": f"Weather · {weather['location']}",
                "reply": reply,
                "query": user_text,
                "sources": [{"label": "Open-Meteo", "url": "https://open-meteo.com", "domain": "open-meteo.com"}],
                "results": [],
                "page": None,
                "source": "open_meteo",
            }
        return {
            "intent": "answer",
            "title": plan.title or "Weather",
            "reply": plan.reply or "I could not look up live weather for that city.",
            "query": user_text,
            "sources": [],
            "results": [],
            "page": None,
            "source": "gemini",
        }

    if plan.intent == "read_url" and plan.url:
        try:
            safe_url = validate_public_url(plan.url)
            page = await read_public_page(safe_url, question=user_text, client=client)
            host = (urlsplit(safe_url).hostname or "").lower()
            return {
                "intent": "read_url",
                "title": plan.title or page["title"],
                "reply": plan.reply or str(page.get("excerpt") or ""),
                "query": query,
                "sources": [{"label": page["title"], "url": page["url"], "domain": host}],
                "results": [],
                "page": page,
                "source": "gemini",
            }
        except UniversalWebError:
            pass

    if plan.intent in {"answer", "browser_task"}:
        return {
            "intent": plan.intent,
            "title": plan.title or "SahayakAI",
            "reply": plan.reply,
            "query": query,
            "sources": [],
            "results": [],
            "page": None,
            "source": "gemini",
        }

    # schemes / web_search: search, READ the top page directly, and return real facts!
    search_query = (
        f"{query} (site:gov.in OR site:nic.in OR site:myscheme.gov.in)"
        if plan.intent == "schemes" and "site:" not in query.lower()
        else query
    )
    results = await search_public_web(search_query, max_results=6, client=client)
    if plan.intent == "schemes" and not results:
        results = await search_public_web(query, max_results=6, client=client)

    page = None
    reply = plan.reply
    if results:
        try:
            page = await read_public_page(results[0]["url"], question=user_text, client=client)
            if not reply:
                reply = str(page.get("excerpt") or results[0].get("snippet") or "")
        except UniversalWebError:
            if not reply:
                reply = str(results[0].get("snippet") or "")

    sources = [
        {"label": item["title"], "url": item["url"], "domain": item["domain"]}
        for item in results[:5]
    ]
    return {
        "intent": plan.intent,
        "title": plan.title or query,
        "reply": reply,
        "query": query,
        "sources": sources,
        "results": results,
        "page": page,
        "source": "gemini",
    }
