import { resolvedLang } from "../utils/messages.js";

function badgeClass(state) {
  if (state === "done") return "badge-verified";
  if (state === "stopped") return "badge-danger";
  if (state === "could_not_finish" || state === "outcome_unknown" || state === "waiting_for_approval") {
    return "badge-demo";
  }
  return "badge-neutral";
}

function formatTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export default function HistoryDrawer({
  open,
  language,
  history,
  activeTaskId,
  onSelect,
  onRefresh,
  onClose,
}) {
  if (!open) return null;
  const hi = resolvedLang(language) === "hi";

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={hi ? "कार्य इतिहास" : "Task history"}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="drawer-head">
          <div>
            <h2 className="card-title">{hi ? "हाल के कार्य" : "Recent tasks"}</h2>
            <p className="muted">
              {history.length} {hi ? "कार्य" : history.length === 1 ? "task" : "tasks"}
            </p>
          </div>
          <div className="action-row" style={{ marginTop: 0 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
              {hi ? "ताज़ा करें" : "Refresh"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              {hi ? "बंद करें" : "Close"}
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {!history.length ? (
            <div className="empty-panel">
              <strong>{hi ? "अभी कोई कार्य नहीं है" : "No tasks yet"}</strong>
              <span>
                {hi
                  ? "शुरू किए गए कार्य यहाँ दिखेंगे ताकि आप परिणाम देख सकें।"
                  : "Tasks you run will appear here so you can reopen results."}
              </span>
            </div>
          ) : (
            history.map((item) => (
              <button
                key={item.task_id}
                type="button"
                className="history-item"
                data-selected={item.task_id === activeTaskId ? "true" : "false"}
                onClick={() => {
                  onSelect(item.task_id);
                  onClose();
                }}
              >
                <div className="history-meta">
                  <span className={`badge ${badgeClass(item.state)}`}>
                    {String(item.state || "").replaceAll("_", " ")}
                  </span>
                  <span>
                    {item.requested_flow} · {formatTime(item.updated_at)}
                  </span>
                </div>
                <span className="history-text">
                  {item.text || item.task_id}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
