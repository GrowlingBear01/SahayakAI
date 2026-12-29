import { useState } from "react";
import { eventMessage, isActiveTask, resolvedLang, t } from "../utils/messages.js";

const STAGES = [
  { id: "plan", en: "Plan", hi: "योजना" },
  { id: "info", en: "Details", hi: "जानकारी" },
  { id: "review", en: "Review", hi: "जाँच" },
  { id: "run", en: "Run", hi: "कार्रवाई" },
  { id: "verify", en: "Verify", hi: "पुष्टि" },
];

function stageIndex(state) {
  switch (state) {
    case "planning":
      return 0;
    case "needs_info":
      return 1;
    case "waiting_for_approval":
      return 2;
    case "working":
    case "submitting":
      return 3;
    case "done":
    case "could_not_finish":
    case "stopped":
    case "outcome_unknown":
      return 4;
    default:
      return -1;
  }
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins > 0 ? `${mins}m ${String(rem).padStart(2, "0")}s` : `${rem}s`;
}

export default function TaskProgress({
  language,
  taskId,
  taskState,
  progress,
  elapsedSeconds,
  onStop,
}) {
  const [copied, setCopied] = useState(false);
  const hi = resolvedLang(language) === "hi";
  if (!taskId && !taskState && !progress?.length) return null;

  const activeIdx = stageIndex(taskState);
  const isErrorState =
    taskState === "could_not_finish" ||
    taskState === "stopped" ||
    taskState === "outcome_unknown";
  const isDone = taskState === "done";
  const active = isActiveTask(taskState);

  const handleCopyId = async () => {
    if (!taskId || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(taskId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <section className="card" aria-label="Task progress">
      <div className="card-header">
        <div>
          <h2 className="card-title">{hi ? "कार्य प्रगति" : "Task progress"}</h2>
          <p className="muted">
            {taskState ? taskState.replaceAll("_", " ") : ""}
            {elapsedSeconds > 0 ? ` · ${formatDuration(elapsedSeconds)}` : ""}
          </p>
        </div>

        <div className="action-row" style={{ marginTop: 0 }}>
          {taskId ? (
            <button type="button" className="btn btn-ghost btn-sm mono" onClick={handleCopyId}>
              {copied ? (hi ? "कॉपी हुआ" : "Copied") : taskId.slice(0, 8)}
            </button>
          ) : null}
          {active ? (
            <button type="button" className="btn btn-danger btn-sm" onClick={onStop}>
              {t("stopTask", language)}
            </button>
          ) : null}
        </div>
      </div>

      <div className="stepper" role="list" aria-label="Workflow steps">
        {STAGES.map((stage, idx) => {
          let status = "pending";
          if (isDone) status = "done";
          else if (idx < activeIdx) status = "done";
          else if (idx === activeIdx) status = isErrorState ? "error" : "active";
          return (
            <div key={stage.id} className="step-node" data-status={status} role="listitem">
              <div className="step-track" />
              <span>{hi ? stage.hi : stage.en}</span>
            </div>
          );
        })}
      </div>

      {progress?.length ? (
        <details className="event-log" open={active}>
          <summary>
            <span>
              {hi ? "लाइव घटनाएँ" : "Live events"} ({progress.length})
            </span>
          </summary>
          <ul>
            {progress.slice(-8).map((event, index) => (
              <li key={`${event.ts || index}-${event.step || index}`}>
                {eventMessage(event, language)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
