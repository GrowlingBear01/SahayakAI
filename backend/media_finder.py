from __future__ import annotations

import logging
import re
from urllib.parse import quote_plus

import httpx


logger = logging.getLogger(__name__)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
)


async def find_youtube_video(
    query: str,
    client: httpx.AsyncClient | None = None,
) -> dict[str, str] | None:
    """Resolves a song or video query to a real playable YouTube embed URL."""
    q = (query or "").strip()
    if not q:
        return None
    url = f"https://www.youtube.com/results?search_query={quote_plus(q)}"

    async def _fetch(c: httpx.AsyncClient) -> str:
        resp = await c.get(url, headers={"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9"})
        resp.raise_for_status()
        return resp.text

    try:
        if client is None:
            async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as c:
                html = await _fetch(c)
        else:
            html = await _fetch(client)
    except httpx.HTTPError as error:
        logger.warning("YouTube media lookup failed: %s", type(error).__name__)
        return None

    # Extract the first real videoId from YouTube's initial data JSON
    match = re.search(r'"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"', html)
    if match is None:
        match = re.search(r'"videoId":"([A-Za-z0-9_-]{11})"', html)
    if match is None:
        return None

    video_id = match.group(1)
    title_match = re.search(
        rf'"videoId":"{re.escape(video_id)}".*?"title":\{{"runs":\[\{{"text":"([^"]+)"',
        html,
    )
    title = title_match.group(1) if title_match else q
    return {
        "video_id": video_id,
        "title": title,
        "thumbnail_url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
        "embed_url": f"https://www.youtube.com/embed/{video_id}?rel=0&playsinline=1&autoplay=1",
        "watch_url": f"https://www.youtube.com/watch?v={video_id}",
    }
