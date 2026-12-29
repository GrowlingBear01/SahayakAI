import { t } from "../utils/messages.js";

export default function Toast({ toast, language, onDismiss }) {
  if (!toast) return null;
  const text = toast.messageKey ? t(toast.messageKey, language) : toast.text;
  if (!text) return null;

  return (
    <div className="toast-container" role="status" aria-live="polite">
      <div className="toast" data-kind={toast.kind || "info"}>
        <span>{text}</span>
        <button type="button" onClick={onDismiss} aria-label="Dismiss notification">
          ×
        </button>
      </div>
    </div>
  );
}
