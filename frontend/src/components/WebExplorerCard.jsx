import { useState } from "react";
import { api } from "../services/api.js";
import { isHttpUrl } from "../utils/approval.js";
import { resolvedLang } from "../utils/messages.js";

function looksLikeUrl(value) {
  const s = String(value || "").trim();
  if (/^https?:\/\//i.test(s)) return true;
  return !s.includes(" ") && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s);
}

export default function WebExplorerCard({ language }) {
  const hi = resolvedLang(language) === "hi";
  const [query, setQuery] = useState("");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [readingUrl, setReadingUrl] = useState(null);
  const [results, setResults] = useState([]);
  const [page, setPage] = useState(null);
  const [error, setError] = useState(null);

  const handleRead = async (url, customQuestion = null) => {
    setReadingUrl(url);
    setError(null);
    try {
      const data = await api.webRead(url, customQuestion ?? (question.trim() || null));
      setPage(data);
    } catch (err) {
      setError(
        err?.detail?.detail ||
          (hi ? "यह वेबसाइट अभी पढ़ी नहीं जा सकी।" : "Could not read that website."),
      );
    } finally {
      setReadingUrl(null);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const raw = query.trim();
    if (!raw) return;
    setError(null);

    if (looksLikeUrl(raw)) {
      await handleRead(raw, question.trim() || null);
      return;
    }

    setLoading(true);
    setPage(null);
    try {
      const payload = await api.webSearch(raw, 6);
      const list = Array.isArray(payload?.results) ? payload.results : [];
      setResults(list);
      if (!list.length) {
        setError(
          hi
            ? "कोई सार्वजनिक परिणाम नहीं मिला। दूसरा शब्द आज़माएँ।"
            : "No public results found. Try a different query or paste a direct URL.",
        );
      }
    } catch (err) {
      setError(
        err?.detail?.detail ||
          (hi ? "खोज सेवा उपलब्ध नहीं है।" : "Public web search could not be reached."),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="spotlight-dock" aria-label={hi ? "सार्वजनिक वेब खोज" : "Universal Web Explorer"}>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <h2 className="card-title">
            {hi ? "सभी सार्वजनिक वेबसाइटों पर खोजें" : "Search across any public website"}
          </h2>
          <p className="card-subtitle">
            {hi
              ? "कोई भी विषय खोजें या सीधा URL पेस्ट करें — बिना API key के भी काम करता है।"
              : "Search the open web or paste any direct URL — read-only, works without API keys."}
          </p>
        </div>
        <span className="badge badge-readonly">{hi ? "केवल पढ़ें" : "READ-ONLY"}</span>
      </div>

      <form className="composer-form" onSubmit={handleSubmit}>
        <input
          className="field-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={
            hi
              ? "उदा.: PM Kisan official portal या https://example.org"
              : "e.g. National Scholarship Portal or https://example.org"
          }
          aria-label="Search query or website URL"
        />
        <input
          className="field-input"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={
            hi
              ? "वैकल्पिक: इस पेज से क्या जानना चाहते हैं?"
              : "Optional: specific question to extract when reading a page"
          }
          aria-label="Optional question for page reading"
        />
        <div className="composer-footer">
          <span className="composer-hint">
            {hi
              ? "लॉगिन, CAPTCHA या निजी नेटवर्क URL अवरुद्ध रहते हैं।"
              : "Safe read-only mode · blocks private IPs, logins, and form submits."}
          </span>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading || Boolean(readingUrl) || !query.trim()}
          >
            {loading
              ? hi
                ? "खोज रहा है…"
                : "Searching…"
              : looksLikeUrl(query)
                ? hi
                  ? "पेज पढ़ें"
                  : "Read page"
                : hi
                  ? "वेब खोजें"
                  : "Search web"}
          </button>
        </div>
      </form>

      {error ? (
        <div className="banner banner-warn" style={{ marginTop: 12, marginBottom: 0 }}>
          <span>{error}</span>
        </div>
      ) : null}

      {results.length ? (
        <div className="candidate-list" style={{ marginTop: 14 }}>
          {results.map((item) => {
            const readingThis = readingUrl === item.url;
            return (
              <article key={item.url} className="candidate-item">
                <div className="candidate-head">
                  <strong>{item.title}</strong>
                  <span className="badge badge-neutral mono">{item.domain}</span>
                </div>
                {item.snippet ? <p className="muted">{item.snippet}</p> : null}
                <div className="action-row" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={readingThis}
                    onClick={() => handleRead(item.url)}
                  >
                    {readingThis
                      ? hi
                        ? "पढ़ रहा है…"
                        : "Reading…"
                      : hi
                        ? "पेज पढ़ें"
                        : "Read page"}
                  </button>
                  {isHttpUrl(item.url) ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-glass btn-sm"
                    >
                      {hi ? "टैब में खोलें" : "Open tab"}
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {page ? (
        <div className="evidence-box" style={{ marginTop: 14 }}>
          <div className="evidence-head">
            <div>
              <strong>{page.title}</strong>
              <p className="muted mono">
                {page.domain} · {page.word_count} words
              </p>
            </div>
            {isHttpUrl(page.url) ? (
              <a
                href={page.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-glass btn-sm"
              >
                {hi ? "स्रोत खोलें" : "Open source"}
              </a>
            ) : null}
          </div>
          <p>{page.excerpt || (hi ? "इस पेज से पाठ नहीं निकाला जा सका।" : "No readable text found on this page.")}</p>
          {Array.isArray(page.links) && page.links.length ? (
            <div className="chip-row">
              {page.links.slice(0, 6).map((link) => (
                <button
                  key={link.url}
                  type="button"
                  className="chip"
                  onClick={() => handleRead(link.url)}
                >
                  {link.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
