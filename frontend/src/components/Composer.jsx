import { copy, resolvedLang, t } from "../utils/messages.js";

export default function Composer({
  language,
  value,
  onChange,
  onSubmit,
  disabled,
  onSuggestion,
  flow,
  webPhase,
  needsInfo,
}) {
  const hi = resolvedLang(language) === "hi";
  let placeholderKey = "typedPlaceholder";
  if (flow === "web") {
    placeholderKey =
      webPhase === "question" ? "websiteQuestionPlaceholder" : "siteNamePlaceholder";
  }

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!value.trim() || disabled) return;
    onSubmit(value);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (value.trim() && !disabled) onSubmit(value);
    }
  };

  return (
    <div>
      <form className="composer-form" onSubmit={handleSubmit}>
        <label htmlFor="sahayak-composer" className="sr-only">
          {t(placeholderKey, language)}
        </label>
        <textarea
          id="sahayak-composer"
          className="composer-textarea"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            needsInfo
              ? hi
                ? "माँगी गई जानकारी यहाँ लिखें…"
                : "Reply with the requested details…"
              : t(placeholderKey, language)
          }
          disabled={disabled}
          rows={3}
        />

        <div className="composer-footer">
          <span className="composer-hint">
            {hi
              ? "भेजने के लिए Enter · नई पंक्ति के लिए Shift+Enter"
              : "Press Enter to send · Shift+Enter for newline"}
          </span>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={disabled || !value.trim()}
          >
            {t("send", language)}
          </button>
        </div>
      </form>

      {!needsInfo ? (
        <div className="chip-row" aria-label="Quick suggestions">
          {copy.suggestions.map((item) => (
            <button
              key={item.id}
              type="button"
              className="chip"
              onClick={() => onSuggestion(item)}
            >
              {hi ? item.text.hi : item.text.en}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
