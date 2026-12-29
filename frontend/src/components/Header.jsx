import { resolvedLang, t } from "../utils/messages.js";

function connectionTone(connection) {
  if (connection === "ok" || connection === "live") return "ok";
  if (connection === "disconnected" || connection === "checking") return "warn";
  return "error";
}

function connectionLabel(connection, runtimeStatus, language) {
  const hi = resolvedLang(language) === "hi";
  if (connection === "checking") return hi ? "जाँच रहा है…" : "Checking…";
  if (connection === "unavailable" || connection === "error") {
    return hi ? "ऑफ़लाइन" : "Backend offline";
  }
  if (connection === "disconnected") return hi ? "दोबारा जुड़ रहा है" : "Reconnecting";
  const agent = runtimeStatus?.browser_agent;
  if (agent === "tinyfish") return hi ? "ऑनलाइन · TinyFish" : "Online · TinyFish";
  if (agent === "mock") return hi ? "ऑनलाइन · डेमो मोड" : "Online · Mock agent";
  return hi ? "ऑनलाइन" : "Online";
}

export default function Header({
  language,
  onLanguage,
  autoSpeak,
  onToggleAutoSpeak,
  connection,
  runtimeStatus,
  historyCount,
  onOpenHistory,
  onNewConversation,
}) {
  const hi = resolvedLang(language) === "hi";

  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            स
          </div>
          <div className="brand-copy">
            <span className="brand-name">{t("brand", language)}</span>
            <span className="brand-tagline">{t("tagline", language)}</span>
          </div>
        </div>

        <div className="topbar-actions">
          <span
            className="status-pill"
            data-tone={connectionTone(connection)}
            title={
              runtimeStatus
                ? `Agent: ${runtimeStatus.browser_agent} · LLM: ${
                    runtimeStatus.llm_configured ? "configured" : "missing"
                  } · Store: ${runtimeStatus.persistence}`
                : undefined
            }
          >
            <span className="status-dot" aria-hidden="true" />
            {connectionLabel(connection, runtimeStatus, language)}
          </span>

          <div className="segmented" role="group" aria-label={t("language", language)}>
            {[
              { id: "en", label: "EN" },
              { id: "hi", label: "हिन्दी" },
              { id: "auto", label: "Auto" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={language === item.id}
                onClick={() => onLanguage(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-pressed={autoSpeak}
            onClick={onToggleAutoSpeak}
            title={autoSpeak ? (hi ? "आवाज़ बंद करें" : "Mute spoken replies") : hi ? "आवाज़ चालू करें" : "Enable spoken replies"}
          >
            {autoSpeak ? (hi ? "आवाज़ चालू" : "Voice on") : hi ? "आवाज़ बंद" : "Muted"}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onOpenHistory}
          >
            {hi ? "इतिहास" : "History"}
            {historyCount > 0 ? <span className="btn-badge">{historyCount}</span> : null}
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onNewConversation}
          >
            {t("newConversation", language)}
          </button>
        </div>
      </div>
    </header>
  );
}
