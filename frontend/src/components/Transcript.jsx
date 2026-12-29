import { resolvedLang } from "../utils/messages.js";

export default function Transcript({
  language,
  messages,
  interimTranscript,
  listening,
}) {
  const hi = resolvedLang(language) === "hi";
  const hasItems = Array.isArray(messages) && messages.length > 0;

  if (!hasItems && !listening) return null;

  return (
    <div className="conversation-feed" aria-live="polite">
      {(messages || []).map((msg) => {
        const isUser = msg.role === "user";
        const isNeedsInfo = msg.state === "needs_info";
        const bubbleClass = isUser
          ? "bubble bubble-user"
          : isNeedsInfo
            ? "bubble bubble-needs-info"
            : "bubble bubble-assistant";
        return (
          <div key={msg.id} className={bubbleClass}>
            <div className="bubble-label">
              <span>{isUser ? (hi ? "आप" : "You") : hi ? "सहायकAI" : "SahayakAI"}</span>
              {isNeedsInfo ? (
                <span className="badge badge-demo">
                  {hi ? "जानकारी चाहिए" : "Needs info"}
                </span>
              ) : null}
            </div>
            <p>{msg.text}</p>
          </div>
        );
      })}

      {listening && interimTranscript ? (
        <div className="bubble bubble-user">
          <div className="bubble-label">
            <span>{hi ? "सुन रहा है…" : "Listening…"}</span>
          </div>
          <p className="muted">{interimTranscript}</p>
        </div>
      ) : null}
    </div>
  );
}
