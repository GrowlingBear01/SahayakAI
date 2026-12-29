from __future__ import annotations

import base64
import logging
import os
import struct

import httpx

from .config import settings


logger = logging.getLogger(__name__)
TTS_MODEL = os.getenv("TTS_MODEL", "gemini-2.5-flash-preview-tts")
TTS_VOICE = os.getenv("TTS_VOICE", "Kore")
TTS_ENDPOINT = (
    f"https://generativelanguage.googleapis.com/v1beta/models/{TTS_MODEL}:generateContent"
)


class TTSError(Exception):
    pass


def pcm16_to_wav(pcm_bytes: bytes, sample_rate: int = 24000, channels: int = 1) -> bytes:
    """Wraps raw signed 16-bit little-endian PCM bytes in a standard RIFF/WAV header."""
    byte_rate = sample_rate * channels * 2
    block_align = channels * 2
    data_size = len(pcm_bytes)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,  # PCM chunk size
        1,   # PCM format
        channels,
        sample_rate,
        byte_rate,
        block_align,
        16,  # bits per sample
        b"data",
        data_size,
    )
    return header + pcm_bytes


_TTS_CACHE: dict[tuple[str, str], bytes] = {}
_TTS_CACHE_MAX = 64


async def synthesize_speech(
    text: str,
    voice: str | None = None,
    client: httpx.AsyncClient | None = None,
) -> bytes:
    clean_text = (text or "").strip()
    if not clean_text:
        raise TTSError("No text provided for speech synthesis.")
    if not settings.llm_api_key:
        raise TTSError("LLM_API_KEY is required for Gemini voice synthesis.")

    # Speak the first ~400 chars for much faster audio synthesis instead of waiting on long lists
    spoken = clean_text[:400]
    chosen_voice = (voice or TTS_VOICE).strip() or "Kore"
    cache_key = (chosen_voice, spoken)
    cached = _TTS_CACHE.get(cache_key)
    if cached is not None:
        return cached
    body = {
        "contents": [{"parts": [{"text": spoken}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": chosen_voice}
                }
            },
        },
    }

    async def _post(c: httpx.AsyncClient) -> httpx.Response:
        return await c.post(
            TTS_ENDPOINT,
            headers={"x-goog-api-key": settings.llm_api_key},
            json=body,
        )

    try:
        if client is None:
            async with httpx.AsyncClient(timeout=25.0) as c:
                response = await _post(c)
        else:
            response = await _post(client)
        response.raise_for_status()
        payload = response.json()
        part = payload["candidates"][0]["content"]["parts"][0]["inlineData"]
        audio_b64 = part["data"]
        pcm_bytes = base64.b64decode(audio_b64)
        wav = pcm16_to_wav(pcm_bytes, sample_rate=24000, channels=1)
        if len(_TTS_CACHE) >= _TTS_CACHE_MAX:
            _TTS_CACHE.pop(next(iter(_TTS_CACHE)))
        _TTS_CACHE[cache_key] = wav
        return wav
    except httpx.HTTPStatusError as error:
        logger.warning("Gemini TTS failed: HTTP %s", error.response.status_code)
        raise TTSError(f"Gemini TTS returned HTTP {error.response.status_code}.") from None
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
        logger.warning("Gemini TTS failed: %s", type(error).__name__)
        raise TTSError("Gemini TTS failed to generate audio.") from None
