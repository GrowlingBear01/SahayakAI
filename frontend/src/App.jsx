import {ArrowUp, Mic, Square, Moon, Sun, History, Volume2, VolumeX, Languages, Landmark, Music2, CloudSun, FilePenLine, Plus} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ApprovalCard from "./components/ApprovalCard.jsx";
import FormInterviewCard from "./components/FormInterviewCard.jsx";
import HistoryDrawer from "./components/HistoryDrawer.jsx";
import LiveBrowserView from "./components/LiveBrowserView.jsx";
import MediaPlayer from "./components/MediaPlayer.jsx";
import ResultCard from "./components/ResultCard.jsx";
import RichText from "./components/RichText.jsx";
import TaskProgress from "./components/TaskProgress.jsx";
import Toast from "./components/Toast.jsx";
import WebsiteChoiceCard from "./components/WebsiteChoiceCard.jsx";
import { useAssistant } from "./hooks/useAssistant.js";
import { api } from "./services/api.js";
import { isHttpUrl } from "./utils/approval.js";
import { isActiveTask, resolvedLang, t } from "./utils/messages.js";
import {
  buildMultiSourceSchemeQuery,
  classifyUnifiedInput,
  isOfficialGovDomain,
  resolveEverydayAction,
} from "./utils/router.js";

const THEME_KEY = "sahayakai.theme.v1";

function loadTheme() {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export default function App() {
  const assistant = useAssistant();
  const [theme, setTheme] = useState(loadTheme);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const [entries, setEntries] = useState([]);
  const [formSession, setFormSession] = useState(null);
  const [webBusy, setWebBusy] = useState(false);
  const [readingUrl, setReadingUrl] = useState(null);
  const inputRef = useRef(null);

  const { language, voice, taskState, connection } = assistant;
  const hi = resolvedLang(language) === "hi";
  const taskActive = isActiveTask(taskState);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  // Automatically wake up the Render backend when the site opens
  useEffect(() => {
    assistant.refreshHealth?.();
  }, []);

  // Retry every 4 seconds while the backend is still spinning up
  useEffect(() => {
    if (connection !== "unavailable") return;
    const timer = setInterval(() => {
      assistant.refreshHealth?.();
    }, 4000);
    return () => clearInterval(timer);
  }, [connection, assistant.refreshHealth]);

  const webEventData =
    assistant.lastEvent?.task_id === assistant.taskId
      ? assistant.lastEvent.data || {}
      : {};
  const webCandidates =
    webEventData.candidates ||
    (assistant.task?.web_candidates || []).map((candidate, index) => ({
      id: String(index + 1),
      ...candidate,
    }));
  const selectedWebsite =
    webEventData.selected_site ||
    webCandidates.find(
      (candidate) => candidate.url === assistant.task?.selected_site_url,
    );
  const webPhase = webEventData.web_phase || assistant.task?.web_phase;

  const hasContent = Boolean(
    entries.length ||
      formSession ||
      assistant.taskId ||
      webBusy ||
      assistant.approval ||
      assistant.result,
  );

  const resetFolio = () => {
    setEntries([]);
    setFormSession(null);
    setWebBusy(false);
    setReadingUrl(null);
    assistant.newConversation();
    inputRef.current?.focus();
  };

  const pushEntry = (entry) => {
    setEntries((current) => [
      {
        id: `${Date.now()}-${current.length}`,
        ...entry,
      },
      ...current,
    ]);
  };

  const speakShort = (phrase) => {
    if (phrase && assistant.autoSpeak) {
      assistant.voice.speak(phrase, { lang: language, key: `form:${Date.now()}` });
    }
  };

  const startFormScan = async (url) => {
    setWebBusy(true);
    try {
      const schema = await api.scanForm(url);
      if (!schema?.fields?.length) throw new Error("no_fields");
      setFormSession({ ...schema, values: {}, currentIndex: 0 });
      const firstLabel = schema.fields[0].label;
      speakShort(
        hi ? `चलिए फ़ॉर्म भरते हैं। ${firstLabel}?` : `Let's fill this form. ${firstLabel}?`,
      );
    } catch (err) {
      pushEntry({
        kind: "error",
        query: url,
        title: hi ? "फ़ॉर्म स्कैन नहीं हो सका" : "Could not scan form",
        reply:
          err?.detail?.detail ||
          (hi
            ? "इस पेज पर भरने लायक सार्वजनिक फ़ॉर्म फ़ील्ड नहीं मिले।"
            : "No public fillable form fields were found on that page."),
        sources: [],
        results: [],
        media: null,
      });
    } finally {
      setWebBusy(false);
    }
  };

  const advanceFormSession = (key, value) => {
    setFormSession((current) => {
      if (!current) return null;
      const nextValues = { ...current.values, [key]: value };
      const nextIdx = current.currentIndex + 1;
      const nextField = current.fields[nextIdx];
      speakShort(
        nextField
          ? `${nextField.label}?`
          : hi
            ? "सभी जानकारी मिल गई। कृपया एक बार जाँच लें।"
            : "All fields collected. Review before filling.",
      );
      return { ...current, values: nextValues, currentIndex: nextIdx };
    });
  };

  const readPublicUrl = async (url, question = null) => {
    setReadingUrl(url);
    try {
      const page = await api.webRead(url, question);
      pushEntry({
        kind: "read_url",
        query: url,
        title: page.title,
        reply: page.excerpt || (hi ? "इस पेज से पाठ नहीं मिला।" : "No readable text found."),
        sources: [{ label: page.domain, url: page.url, domain: page.domain }],
        results: [],
        media: null,
      });
    } catch (err) {
      pushEntry({
        kind: "error",
        query: url,
        title: hi ? "पेज पढ़ा नहीं जा सका" : "Could not read page",
        reply:
          err?.detail?.detail ||
          (hi ? "यह वेबसाइट अभी पढ़ी नहीं जा सकी।" : "That website could not be read."),
        sources: [],
        results: [],
        media: null,
      });
    } finally {
      setReadingUrl(null);
    }
  };

  const handleSubmit = async (rawText) => {
    const text = String(rawText ?? assistant.typed ?? "").trim();
    if (!text) return;

    if (formSession && formSession.currentIndex < formSession.fields.length) {
      const activeField = formSession.fields[formSession.currentIndex];
      assistant.setTyped("");
      if (/^(skip|छोड़ें|next)$/i.test(text) && !activeField.required) {
        advanceFormSession(activeField.key, "__skipped__");
      } else {
        advanceFormSession(activeField.key, text);
      }
      return;
    }

    if (assistant.taskId && taskState === "needs_info") {
      await assistant.startTask(text);
      return;
    }

    const scanMatch = text.match(
      /^(?:scan|fill|form)\s+(https?:\/\/\S+|[a-z0-9-]+\.[a-z0-9.-]+\S*)$/i,
    );
    if (scanMatch) {
      assistant.setTyped("");
      await startFormScan(scanMatch[1]);
      return;
    }

    assistant.setTyped("");
    setWebBusy(true);

    try {
      const data = await api.assist(text, language);
      const intent = data?.intent || "answer";

      if (intent === "demo_form") {
        assistant.setFlow("demo");
        await assistant.startTask(text);
        return;
      }

      pushEntry({
        kind: intent,
        query: text,
        title: data.title || text,
        reply: data.reply || "",
        media: data.media || null,
        sources: Array.isArray(data.sources) ? data.sources : [],
        results: Array.isArray(data.results) ? data.results : [],
      });

      if (data.reply && assistant.autoSpeak) {
        assistant.voice.speak(data.reply, {
          lang: language,
          key: `assist:${Date.now()}`,
        });
      }
    } catch {
      const fallbackIntent = classifyUnifiedInput(text);
      if (fallbackIntent === "demo") {
        assistant.setFlow("demo");
        await assistant.startTask(text);
      } else if (fallbackIntent === "action") {
        const action = resolveEverydayAction(text);
        pushEntry({
          kind: "answer",
          query: text,
          title: hi ? action?.titleHi : action?.title,
          reply: hi ? action?.subtitleHi : action?.subtitle,
          sources: (action?.links || []).map((l) => ({
            label: hi ? l.labelHi : l.label,
            url: l.url,
            domain: l.domain,
          })),
          results: [],
          media: null,
        });
      } else {
        try {
          const query =
            fallbackIntent === "schemes" ? buildMultiSourceSchemeQuery(text) : text;
          const payload = await api.webSearch(query, 6);
          const list = Array.isArray(payload?.results) ? payload.results : [];
          pushEntry({
            kind: fallbackIntent === "schemes" ? "schemes" : "web_search",
            query: text,
            title: text,
            reply: list.length
              ? list[0].snippet || ""
              : hi
                ? "इस सवाल का सीधा उत्तर अभी नहीं मिला।"
                : "No direct answer found right now.",
            results: list,
            sources: list.slice(0, 4).map((r) => ({
              label: r.title,
              url: r.url,
              domain: r.domain,
            })),
            media: null,
          });
        } catch {
          pushEntry({
            kind: "error",
            query: text,
            title: hi ? "संपर्क नहीं हो पाया" : "Connection issue",
            reply: hi
              ? "सर्वर से संपर्क नहीं हो पाया। कृपया थोड़ी देर बाद फिर कोशिश करें।"
              : "Could not reach the backend. Please try again in a moment.",
            sources: [],
            results: [],
            media: null,
          });
        }
      }
    } finally {
      setWebBusy(false);
    }
  };

  const launchTinyFishMyScheme = async (query) => {
    assistant.setFlow("discovery");
    await assistant.startTask(
      query ||
        (hi ? "myScheme पर सूचीबद्ध योजनाएँ खोजें" : "Find schemes listed on myScheme"),
    );
  };

  const actions = [
    [Landmark, hi ? "?????? ???????" : "Find schemes", hi ? "??????? ?? ??? ?????? ??????? ????" : "Find government schemes for farmers in India"],
    [CloudSun, hi ? "???? ?????" : "Check weather", hi ? "?? ?????? ?? ???? ???? ???" : "What is the weather in New Delhi today?"],
    [Music2, hi ? "???? ?????" : "Play music", hi ? "???? ???? " : "Play song "],
    [FilePenLine, hi ? "?????? ????" : "Fill a form", hi ? "???? ?????? ????" : "Fill the demo form"],
  ];
  const disabled = webBusy || (assistant.busy && taskState !== "needs_info" && !assistant.approval);
  const micProps = {
    type: "button",
    "aria-label": voice.listening ? "Stop listening" : "Speak",
    onClick: voice.listening ? voice.stopListening : voice.startListening,
    disabled: disabled || !voice.support.recognition,
  };

  return (
    <div className="assistant-app" data-active={hasContent}>
      <header className="toolbar">
        <button className="brand" onClick={resetFolio}>
          <span className="mark" aria-hidden="true"><i/><i/><i/><i/><i/></span>
          Sahayak<span>AI</span>
        </button>
        <div className="tools">
          {hasContent && <button onClick={resetFolio} aria-label="New conversation"><Plus/></button>}
          <label className="language">
            <Languages/>
            <select aria-label={t("language", language)} value={language} onChange={e => assistant.setLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">??????</option>
              <option value="auto">Auto</option>
            </select>
          </label>
          <button aria-label="Spoken replies" aria-pressed={assistant.autoSpeak} onClick={() => {
            if (assistant.autoSpeak) voice.stopSpeech();
            assistant.setAutoSpeak(value => !value);
          }}>{assistant.autoSpeak ? <Volume2/> : <VolumeX/>}</button>
          <button aria-label="History" onClick={() => {
            assistant.refreshHistory();
            setArchiveOpen(true);
          }}><History/></button>
          <button aria-label="Toggle theme" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
            {theme === "light" ? <Moon/> : <Sun/>}
          </button>
        </div>
      </header>
      <main className="workspace">
        {!hasContent && (
          <div className="welcome">
            <button className="orb" {...micProps} data-listening={voice.listening}>
              <span className="wave" aria-hidden="true">
                {[12, 30, 52, 34, 66, 42, 24, 12].map((height, index) => (
                  <i key={index} style={{height, animationDelay: index * 80 + "ms"}}/>
                ))}
              </span>
            </button>
            <h1>{hi ? "??????" : "Namaste"}<span>!</span></h1>
            <p>{hi ? "?? ??? ???? ???? ??? ?? ???? ????" : "How can I help you today?"}</p>
          </div>
        )}
        <form className="composer" onSubmit={event => {
          event.preventDefault();
          handleSubmit(assistant.typed);
        }}>
          <input ref={inputRef} aria-label="Ask SahayakAI" value={assistant.typed}
            onChange={event => assistant.setTyped(event.target.value)} disabled={disabled}
            placeholder={formSession?.fields[formSession.currentIndex]?.label ||
              (voice.listening ? (hi ? "??? ??? ????" : "Listening?") :
                hi ? "????? ?? ??? ?? ??????" : "Ask Sahayak anything?")}/>
          <button className="mic" {...micProps}>{voice.listening ? <Square/> : <Mic/>}</button>
          <button type="submit" className="send" aria-label="Send"
            disabled={disabled || !assistant.typed.trim()}><ArrowUp/></button>
        </form>
        {!hasContent && (
          <nav className="shortcuts" aria-label="Quick actions">
            {actions.map(([Icon, name, prompt]) => (
              <button key={name} onClick={() => {
                if (Icon === Music2) {
                  assistant.setTyped(prompt);
                  inputRef.current?.focus();
                } else {
                  handleSubmit(prompt);
                }
              }}><Icon/>{name}</button>
            ))}
          </nav>
        )}
        {voice.speaking && <button className="btn btn-secondary" onClick={voice.stopSpeech}>{t("interrupt", language)}</button>}
        {connection === "unavailable" ? (
          <div className="banner banner-info" role="status">
            <span>
              {hi
                ? "सर्वर शुरू हो रहा है (पहली बार 30–60 सेकंड लग सकते हैं)…"
                : "Waking up server (takes 30–60s on first load)…"}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={assistant.refreshHealth}
            >
              {hi ? "फिर जाँचें" : "Retry"}
            </button>
          </div>
        ) : null}

        {assistant.voiceDraftPending ? (
          <div className="banner banner-info">
            <span>{t("voiceReviewRequest", language)}</span>
          </div>
        ) : null}

        {webBusy ? (
          <div className="thinking-bar">
            {hi ? "सहायकAI आपके लिए जानकारी तैयार कर रही है…" : "Preparing your entry…"}
          </div>
        ) : null}

        <FormInterviewCard
          session={formSession}
          hi={hi}
          onAnswer={advanceFormSession}
          onBack={() =>
            setFormSession((cur) =>
              cur && cur.currentIndex > 0
                ? { ...cur, currentIndex: cur.currentIndex - 1 }
                : cur,
            )
          }
          onEditField={(key, val) =>
            setFormSession((cur) =>
              cur ? { ...cur, values: { ...cur.values, [key]: val } } : null,
            )
          }
          onSkip={(key) => advanceFormSession(key, "__skipped__")}
          onCancel={() => setFormSession(null)}
        />

        <TaskProgress
          language={language}
          taskId={assistant.taskId}
          taskState={taskState}
          progress={assistant.progress}
          elapsedSeconds={assistant.elapsedSeconds}
          onStop={assistant.stopTask}
        />

        <ApprovalCard
          language={language}
          approval={assistant.approval}
          taskValues={assistant.task?.values}
          busy={assistant.approvalBusy}
          flowMismatch={assistant.flowMismatch}
          onApprove={() => assistant.approve(null)}
          onEdit={(edits) => assistant.approve(edits)}
          onCancel={assistant.cancelApproval}
        />

        <WebsiteChoiceCard
          language={language}
          phase={webPhase}
          candidates={webCandidates}
          selectedSite={selectedWebsite}
          onSelect={assistant.startTask}
        />

        <LiveBrowserView
          language={language}
          url={assistant.streamingUrl}
          action={assistant.liveBrowserAction}
          active={taskActive || Boolean(assistant.streamingUrl)}
        />

        <ResultCard
          language={language}
          result={assistant.result}
          onRetryWebsiteSearch={() => assistant.startTask(assistant.userUtterance)}
          onSwitchDemo={() => {
            resetFolio();
            assistant.setFlow("demo");
            assistant.setTyped(t("demoFallbackRequest", language));
          }}
        />

        {entries.map((entry, idx) => {
            const isLatest = idx === 0;
            const kindLabel =
              entry.kind === "play_media"
                ? "Media"
                : entry.kind === "weather"
                  ? "Live weather"
                  : entry.kind === "schemes"
                    ? "Government schemes"
                    : entry.kind === "read_url"
                      ? "Page summary"
                      : entry.kind === "error"
                        ? "Error"
                        : "Answer";
            return (
              <article key={entry.id} className="spread" data-kind={entry.kind}>
                <div className="spread-meta">
                  <span className="spread-kind">{kindLabel}</span>
                  {entry.query ? (
                    <span className="muted" style={{ fontSize: "0.8rem" }}>
                      {entry.query}
                    </span>
                  ) : null}

                  {Array.isArray(entry.sources) && entry.sources.length ? (
                    <div className="spread-sources">
                      {entry.sources.map((src) => {
                        if (!isHttpUrl(src.url)) return null;
                        const official = isOfficialGovDomain(src.domain);
                        return (
                          <a key={src.url} href={src.url} target="_blank" rel="noopener noreferrer">
                            {official ? "Gov · " : ""}
                            {src.domain || src.label}
                          </a>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                <div className="spread-body">
                  <h2 className="spread-title">{entry.title || entry.query}</h2>

                  {entry.reply ? <RichText text={entry.reply} /> : null}

                  {entry.media?.video_id ? (
                    <MediaPlayer
                      key={entry.media.video_id}
                      media={entry.media}
                      hi={hi}
                      autoPlayAfterSpeech={Boolean(assistant.autoSpeak) && isLatest}
                      isSpeaking={voice.speaking}
                    />
                  ) : null}

                  {Array.isArray(entry.results) && entry.results.length ? (
                    <div className="candidate-list">
                      {entry.results.slice(0, 4).map((res) => (
                        <div key={res.url} className="candidate-item">
                          <div className="candidate-head">
                            <strong>{res.title}</strong>
                            <div className="action-row" style={{ marginTop: 0 }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={readingUrl === res.url}
                                onClick={() => readPublicUrl(res.url, entry.query)}
                              >
                                {readingUrl === res.url
                                  ? hi
                                    ? "पढ़ रही हूँ…"
                                    : "Reading…"
                                  : hi
                                    ? "पढ़ें"
                                    : "Read page"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => startFormScan(res.url)}
                              >
                                {hi ? "फ़ॉर्म स्कैन" : "Scan form"}
                              </button>
                            </div>
                          </div>
                          {res.snippet ? <p className="muted">{res.snippet}</p> : null}
                        </div>
                      ))}
                      {entry.kind === "schemes" ? (
                        <div className="action-row">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => launchTinyFishMyScheme(entry.query)}
                          >
                            {hi ? "TinyFish से गहराई से जाँचें" : "Deep check myScheme"}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
      </main>

      <HistoryDrawer
        open={archiveOpen}
        language={language}
        history={assistant.history}
        activeTaskId={assistant.taskId}
        onSelect={assistant.selectHistoryTask}
        onRefresh={assistant.refreshHistory}
        onClose={() => setArchiveOpen(false)}
      />

      <Toast
        toast={assistant.toast}
        language={language}
        onDismiss={() => assistant.setToast(null)}
      />
    </div>
  );
}
