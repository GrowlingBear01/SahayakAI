import { isHttpUrl } from "../utils/approval.js";
import { t } from "../utils/messages.js";

export default function LiveBrowserView({ language, url, action, active }) {
  if (!active && !url) return null;
  const safeUrl = isHttpUrl(url) ? url : null;

  return (
    <section className="card" aria-label={t("livePreview", language)}>
      <div className="card-header">
        <div>
          <h2 className="card-title">{t("livePreview", language)}</h2>
          {action ? (
            <p className="muted">
              {t("liveBrowserAction", language)}: <strong>{action}</strong>
            </p>
          ) : null}
        </div>
        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-sm"
          >
            Open tab
          </a>
        ) : null}
      </div>

      {safeUrl ? (
        <div className="browser-frame-wrap">
          <iframe
            className="browser-frame"
            src={safeUrl}
            title={t("livePreview", language)}
            sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
            referrerPolicy="no-referrer"
          />
        </div>
      ) : (
        <div className="browser-placeholder">
          {active ? t("livePreviewStarting", language) : t("previewUnavailable", language)}
        </div>
      )}
    </section>
  );
}
