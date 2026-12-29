import { isHttpUrl } from "../utils/approval.js";
import { t } from "../utils/messages.js";

function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export default function WebsiteChoiceCard({
  language,
  phase,
  candidates,
  selectedSite,
  onSelect,
}) {
  if (phase === "site_choice" && Array.isArray(candidates) && candidates.length) {
    return (
      <section className="card" aria-label={t("chooseWebsite", language)}>
        <div className="card-header">
          <div>
            <h2 className="card-title">{t("chooseWebsite", language)}</h2>
            <p className="card-subtitle">{t("chooseWebsiteHelp", language)}</p>
          </div>
          <span className="badge badge-readonly">
            {candidates.length}
          </span>
        </div>

        <div className="candidate-list">
          {candidates.map((candidate, index) => {
            const id = String(candidate.id || index + 1);
            const host = hostnameOf(candidate.url);
            const safeUrl = isHttpUrl(candidate.url) ? candidate.url : null;
            return (
              <article className="candidate-item" key={`${candidate.url}-${id}`}>
                <div className="candidate-head">
                  <strong>{candidate.name}</strong>
                  <span className="badge badge-neutral">
                    {t("siteConfidence", language)}: {candidate.confidence}
                  </span>
                </div>
                {host ? (
                  <p className="mono muted">
                    {safeUrl ? (
                      <a href={safeUrl} target="_blank" rel="noopener noreferrer">
                        {host}
                      </a>
                    ) : (
                      host
                    )}
                  </p>
                ) : null}
                <p className="muted">{candidate.reason}</p>
                <div className="action-row" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onSelect(id)}
                  >
                    {t("chooseThisSite", language)}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  if (phase === "question" && selectedSite) {
    const host = hostnameOf(selectedSite.url);
    return (
      <section className="card" aria-label={t("selectedWebsite", language)}>
        <div className="card-header">
          <div>
            <h2 className="card-title">{t("selectedWebsite", language)}</h2>
            <p className="card-subtitle">
              {selectedSite.name}
              {host ? ` (${host})` : ""}
            </p>
          </div>
          <span className="badge badge-readonly">READ-ONLY</span>
        </div>
        <p className="muted">{t("readOnlyWebsiteNotice", language)}</p>
      </section>
    );
  }

  return null;
}
