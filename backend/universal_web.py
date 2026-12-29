from __future__ import annotations

import ipaddress
import re
import socket
from html.parser import HTMLParser
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

import httpx


USER_AGENT = (
    "SahayakAI-ReadOnly/1.0 (+https://github.com/GrowlingBear01/SahayakAI)"
)
WIKIPEDIA_API_URL = "https://en.wikipedia.org/w/api.php"
MAX_HTML_BYTES = 1_500_000


class UniversalWebError(Exception):
    pass


def validate_public_url(raw_url: str) -> str:
    url = str(raw_url or "").strip()
    if not url:
        raise UniversalWebError("Please provide a valid public website URL.")
    if not re.match(r"^https?://", url, re.IGNORECASE):
        url = f"https://{url}"

    parsed = urlsplit(url)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise UniversalWebError("Only http and https public URLs are allowed.")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or "." not in host:
        raise UniversalWebError("Please enter a valid public domain name.")
    if host in {"localhost", "127.0.0.1", "0.0.0.0"} or host.endswith(".local"):
        raise UniversalWebError("Local and private addresses cannot be opened.")

    # Check literal IPs directly
    try:
        ip = ipaddress.ip_address(host)
        if not ip.is_global:
            raise UniversalWebError("Private or non-public IP addresses are blocked.")
    except ValueError:
        pass

    return url


def _ensure_resolved_host_is_public(url: str) -> None:
    host = (urlsplit(url).hostname or "").strip().lower().rstrip(".")
    if not host:
        raise UniversalWebError("Missing hostname.")
    try:
        infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except OSError:
        return  # Let httpx report the DNS/network failure cleanly
    for info in infos:
        addr = info[4][0]
        try:
            ip = ipaddress.ip_address(addr)
        except ValueError:
            continue
        if not ip.is_global:
            raise UniversalWebError("Blocked non-public destination address.")


def _clean_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def _unwrap_ddg_url(href: str) -> str:
    href = (href or "").strip()
    if not href:
        return ""
    if href.startswith("//"):
        href = f"https:{href}"
    parsed = urlsplit(href)
    if "duckduckgo.com" in (parsed.hostname or "") and parsed.path.startswith("/l/"):
        qs = parse_qs(parsed.query)
        target = qs.get("uddg", [""])[0]
        if target:
            return unquote(target)
    return href


class _DuckDuckGoParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.results: list[dict[str, str]] = []
        self._in_title = False
        self._in_snippet = False
        self._current: dict[str, str] | None = None
        self._buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr = dict(attrs)
        cls = attr.get("class") or ""
        if tag == "a" and "result__a" in cls:
            if self._current and self._current.get("url"):
                self.results.append(self._current)
            href = _unwrap_ddg_url(attr.get("href") or "")
            self._current = {"title": "", "url": href, "snippet": ""}
            self._in_title = True
            self._buf = []
        elif tag in {"a", "div"} and "result__snippet" in cls and self._current:
            self._in_snippet = True
            self._buf = []

    def handle_data(self, data: str) -> None:
        if self._in_title or self._in_snippet:
            self._buf.append(data)

    def handle_endtag(self, tag: str) -> None:
        if self._in_title and tag == "a" and self._current is not None:
            self._current["title"] = _clean_whitespace("".join(self._buf))
            self._in_title = False
            self._buf = []
        elif self._in_snippet and tag in {"a", "div"} and self._current is not None:
            self._current["snippet"] = _clean_whitespace("".join(self._buf))
            self._in_snippet = False
            self._buf = []

    def close(self) -> None:
        super().close()
        if self._current and self._current.get("url"):
            self.results.append(self._current)
            self._current = None


class _ReadablePageParser(HTMLParser):
    SKIP_TAGS = {"script", "style", "noscript", "svg", "iframe", "header", "footer", "nav"}

    def __init__(self, base_url: str) -> None:
        super().__init__()
        self.base_url = base_url
        self.title = ""
        self._in_title = False
        self._skip_depth = 0
        self._title_buf: list[str] = []
        self._text_chunks: list[str] = []
        self._current_link: str | None = None
        self._link_buf: list[str] = []
        self.links: list[dict[str, str]] = []
        self._seen_links: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "title":
            self._in_title = True
            return
        if t in self.SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth == 0 and t == "a":
            href = dict(attrs).get("href") or ""
            if href and not href.startswith(("#", "javascript:", "mailto:", "tel:")):
                full = urljoin(self.base_url, href)
                if full.startswith(("http://", "https://")) and full not in self._seen_links:
                    self._current_link = full
                    self._link_buf = []

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_buf.append(data)
            return
        if self._skip_depth == 0:
            cleaned = _clean_whitespace(data)
            if cleaned:
                self._text_chunks.append(cleaned)
            if self._current_link is not None:
                self._link_buf.append(cleaned)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title" and self._in_title:
            self.title = _clean_whitespace("".join(self._title_buf))
            self._in_title = False
            return
        if t in self.SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
            return
        if t == "a" and self._current_link is not None:
            label = _clean_whitespace(" ".join(self._link_buf))
            if label and len(label) >= 3 and len(self.links) < 12:
                self._seen_links.add(self._current_link)
                self.links.append({"name": label[:120], "url": self._current_link})
            self._current_link = None
            self._link_buf = []

    @property
    def text(self) -> str:
        return _clean_whitespace(" ".join(self._text_chunks))


def _strip_boilerplate(text: str) -> str:
    cleaned = _clean_whitespace(text)
    # Remove common Wikipedia navigation/header prefixes
    cleaned = re.sub(
        r"^Jump to content\s+From Wikipedia,\s*the free encyclopedia\s*",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"^Look up\s+\S+\s+in Wiktionary,\s*the free dictionary\.\s*",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    return cleaned.strip()


def _select_relevant_excerpt(text: str, question: str | None, max_chars: int = 1200) -> str:
    text = _strip_boilerplate(text)
    if not text:
        return ""
    if not question:
        return text[:max_chars]

    words = [
        w.lower()
        for w in re.findall(r"[a-zA-Z0-9\u0900-\u097F]{3,}", question)
    ]
    if not words:
        return text[:max_chars]

    sentences = re.split(r"(?<=[.!?।])\s+", text)
    scored: list[tuple[int, int, str]] = []
    for idx, sentence in enumerate(sentences):
        low = sentence.lower()
        score = sum(1 for w in words if w in low)
        if score > 0:
            scored.append((score, -idx, sentence))
    if not scored:
        return text[:max_chars]

    scored.sort(reverse=True)
    picked: list[str] = []
    total = 0
    for _, _, sentence in scored:
        if total + len(sentence) + 1 > max_chars and picked:
            break
        picked.append(sentence)
        total += len(sentence) + 1
    return " ".join(picked)


async def _search_via_gemini(
    query: str,
    limit: int,
    client: httpx.AsyncClient | None = None,
) -> list[dict[str, str]]:
    from .config import settings
    from .website_search import GeminiWebsiteSearch

    if not settings.llm_api_key:
        return []
    searcher = GeminiWebsiteSearch(
        api_key=settings.llm_api_key,
        model=settings.llm_model,
        client=client,
    )
    output = await searcher.resolve(query)
    items: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    for candidate in output.candidates:
        try:
            safe_url = validate_public_url(candidate.url)
        except UniversalWebError:
            continue
        if safe_url in seen_urls:
            continue
        seen_urls.add(safe_url)
        host = (urlsplit(safe_url).hostname or "").lower()
        items.append(
            {
                "title": candidate.name or host,
                "url": safe_url,
                "domain": host,
                "snippet": candidate.reason or "",
            }
        )
        if len(items) >= limit:
            break
    return items


_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "what", "when", "where",
    "how", "why", "who", "can", "are", "was", "were", "will", "have", "has",
    "about", "into", "your", "our", "you", "official", "portal", "site", "website",
    "form", "page", "info", "details", "online", "india", "indian",
    "kya", "kab", "kaise", "kahan", "kaun", "kitna", "ka", "ki", "ke", "ko",
    "se", "me", "mein", "par", "hai", "hain", "ahi", "tha", "thi", "ho", "hota",
    "bhar", "sakte", "sakti", "kar", "karna", "chahiye", "mujhe", "mera", "meri",
    "mere", "aap", "koi", "kuch", "batao", "dudho", "dhundo", "dekhna", "ache",
}


def _query_keywords(query: str) -> list[str]:
    words = re.findall(r"[a-zA-Z0-9\u0900-\u097F]{2,}", (query or "").lower())
    return [w for w in words if w not in _STOPWORDS]


def _filter_relevant_results(
    query: str,
    results: list[dict[str, str]],
) -> list[dict[str, str]]:
    keywords = _query_keywords(query)
    if not keywords:
        return results

    scored: list[tuple[int, int, dict[str, str]]] = []
    for idx, item in enumerate(results):
        title_low = (item.get("title") or "").lower()
        body_low = (item.get("snippet") or "").lower()
        url_low = (item.get("url") or "").lower()
        title_hits = sum(1 for k in keywords if k in title_low)
        body_hits = sum(1 for k in keywords if k in body_low or k in url_low)
        score = title_hits * 3 + body_hits
        if score > 0:
            scored.append((score, -idx, item))

    scored.sort(key=lambda pair: (pair[0], pair[1]), reverse=True)
    return [item for _, _, item in scored]


async def _search_via_wikipedia(
    query: str,
    limit: int,
    client: httpx.AsyncClient | None = None,
) -> list[dict[str, str]]:
    params = {
        "action": "query",
        "list": "search",
        "srsearch": query,
        "srlimit": str(limit),
        "format": "json",
        "utf8": "1",
    }

    async def _get(c: httpx.AsyncClient) -> dict:
        response = await c.get(
            WIKIPEDIA_API_URL,
            params=params,
            headers={"User-Agent": USER_AGENT},
        )
        response.raise_for_status()
        return response.json()

    if client is None:
        async with httpx.AsyncClient(timeout=15.0) as c:
            data = await _get(c)
    else:
        data = await _get(client)

    raw_hits = data.get("query", {}).get("search", [])
    results: list[dict[str, str]] = []
    for hit in raw_hits:
        title = _clean_whitespace(str(hit.get("title") or ""))
        if not title:
            continue
        snippet = _clean_whitespace(re.sub(r"<[^>]+>", " ", str(hit.get("snippet") or "")))
        url = f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}"
        results.append(
            {
                "title": title,
                "url": url,
                "domain": "en.wikipedia.org",
                "snippet": snippet,
            }
        )
    # Filter out irrelevant fuzzy hits (e.g., GATE article returned for a UPSC query)
    return _filter_relevant_results(query, results)


async def search_public_web(
    query: str,
    max_results: int = 6,
    client: httpx.AsyncClient | None = None,
) -> list[dict[str, str]]:
    q = _clean_whitespace(query)
    if not q:
        raise UniversalWebError("Please enter a search query.")
    limit = max(1, min(max_results, 10))

    # 1. Prefer sanctioned Gemini Google Search grounding when LLM_API_KEY is configured
    try:
        gemini_results = await _search_via_gemini(q, limit, client=client)
        if gemini_results:
            return gemini_results
    except Exception:
        pass

    # 2. Fall back to Wikipedia's official public Search API (no scraping/bot-checks)
    try:
        return await _search_via_wikipedia(q, limit, client=client)
    except httpx.HTTPError as error:
        raise UniversalWebError(
            f"Public web search could not be reached ({type(error).__name__})."
        ) from None


async def read_public_page(
    raw_url: str,
    question: str | None = None,
    client: httpx.AsyncClient | None = None,
) -> dict[str, object]:
    safe_url = validate_public_url(raw_url)
    _ensure_resolved_host_is_public(safe_url)

    async def _do_get(c: httpx.AsyncClient) -> tuple[str, str, str]:
        response = await c.get(
            safe_url,
            headers={"User-Agent": USER_AGENT},
            follow_redirects=True,
        )
        response.raise_for_status()
        final_url = validate_public_url(str(response.url))
        content_type = response.headers.get("content-type", "")
        if "text/html" not in content_type and "text/plain" not in content_type:
            raise UniversalWebError(f"Unsupported page content type: {content_type or 'unknown'}.")
        return final_url, content_type, response.text[:MAX_HTML_BYTES]

    try:
        if client is None:
            async with httpx.AsyncClient(timeout=20.0) as c:
                final_url, content_type, body = await _do_get(c)
        else:
            final_url, content_type, body = await _do_get(client)
    except UniversalWebError:
        raise
    except httpx.HTTPStatusError as error:
        raise UniversalWebError(
            f"The website returned HTTP {error.response.status_code} (it may require login or block automated reading)."
        ) from None
    except httpx.HTTPError as error:
        raise UniversalWebError(
            f"Could not read that website ({type(error).__name__})."
        ) from None

    if "text/plain" in content_type:
        full_text = _clean_whitespace(body)
        return {
            "url": final_url,
            "domain": (urlsplit(final_url).hostname or "").lower(),
            "title": final_url,
            "excerpt": _select_relevant_excerpt(full_text, question),
            "word_count": len(full_text.split()),
            "links": [],
        }

    parser = _ReadablePageParser(final_url)
    parser.feed(body)
    parser.close()
    full_text = parser.text
    return {
        "url": final_url,
        "domain": (urlsplit(final_url).hostname or "").lower(),
        "title": parser.title or (urlsplit(final_url).hostname or final_url),
        "excerpt": _select_relevant_excerpt(full_text, question),
        "word_count": len(full_text.split()),
        "links": parser.links,
    }
