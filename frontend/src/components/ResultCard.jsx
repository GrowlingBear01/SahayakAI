import { useState } from "react";
import { isHttpUrl } from "../utils/approval.js";
import { resolvedLang, t } from "../utils/messages.js";

const TITLES = {
  done: "done",
  could_not_finish: "couldNotFinish",
  stopped: "stopped",
  outcome_unknown: "outcomeUnknown",
};

const STATE_BADGE = {
  done: "badge-verified",
  could_not_finish: "badge-demo",
  outcome_unknown: "badge-demo",
  stopped: "badge-danger",
};

const EVIDENCE_LABEL = {
  extracted_text: "evidenceExtracted",
  agent_reported: "evidenceReported",
  verified_confirmation: "evidenceVerified",
};

const HUMAN_ACTION_LABEL = {
  captcha: "needsHumanCaptcha",
  otp: "needsHumanOtp",
  login: "needsHumanLogin",
  blocked: "needsHumanBlocked",
};

export default function ResultCard({
  language,
  result,
  onSwitchDemo,
  onRetryWebsiteSearch,
}) {
  const [copiedKey, setCopiedKey] = useState(null);
  if (!result) return null;

  const hi = resolvedLang(language) === "hi";
  const titleKey = TITLES[result.state] || "couldNotFinish";
  const evidence = result.evidence;
  const kind = evidence?.kind;
  const summary = hi
    ? result.summary_hi || result.summary_en
    : result.summary_en || result.summary_hi;
  const note =
    result.note === "stop_too_late" ? t("stopTooLate", language) : result.note;
  const isDiscovery = result.flow_id === "myscheme_discovery";
  const schemes = Array.isArray(result.schemes) ? result.schemes : [];
  const webSources = Array.isArray(result.web_sources) ? result.web_sources : [];
  const selectedSite = result.selected_site;
  const isWebResearch =
    result.flow_id === "web_discovery" &&
    (selectedSite || result.web_answer || webSources.length > 0);
  const canRetryWebsiteSearch = result.reason === "website_search_rate_limited";

  let selectedHost = "";
  try {
    selectedHost = new URL(selectedSite?.url).hostname;
  } catch {
    selectedHost = "";
  }

  const copyText = async (key, text) => {
    if (!text || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <section
      className="card card-result"
      data-state={result.state}
      aria-live="polite"
    >
      <div className="card-header">
        <h2 className="card-title">{t(titleKey, language)}</h2>
        <span className={`badge ${STATE_BADGE[result.state] || "badge-neutral"}`}>
          {result.state.replaceAll("_", " ")}
        </span>
      </div>

      <p>{summary}</p>
      {note ? <p className="muted" style={{ marginTop: 6 }}>{note}</p> : null}
      {isDiscovery ? (
        <p className="muted" style={{ marginTop: 6 }}>
          {t("discoveryDisclaimer", language)}
        </p>
      ) : null}

      {isWebResearch ? (
        <>
          <p className="muted" style={{ marginTop: 8 }}>
            {t("websiteResearchDisclaimer", language)}
          </p>
          {selectedSite ? (
            <p className="muted" style={{ marginTop: 4 }}>
              <strong>{selectedSite.name}</strong>
              {selectedHost ? ` (${selectedHost})` : ""}
            </p>
          ) : null}
          {result.web_answer ? (
            <div className="evidence-box">
              <div className="evidence-head">
                <strong>{t("websiteAnswer", language)}</strong>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => copyText("web", result.web_answer)}
                >
                  {copiedKey === "web" ? (hi ? "कॉपी हुआ" : "Copied") : hi ? "कॉपी" : "Copy"}
                </button>
              </div>
              <p>{result.web_answer}</p>
            </div>
          ) : null}
          {webSources.length ? (
            <div className="scheme-list">
              <h3 className="card-title" style={{ fontSize: "0.9rem" }}>
                {t("websiteSources", language)}
              </h3>
              {webSources.map((source) => (
                <div className="scheme-item" key={source.url}>
                  <a href={source.url} target="_blank" rel="noopener noreferrer">
                    {source.name}
                  </a>
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}

      {schemes.length ? (
        <div className="scheme-list">
          <h3 className="card-title" style={{ fontSize: "0.9rem" }}>
            {t("schemeListings", language)}
          </h3>
          {schemes.map((scheme, index) => (
            <article className="scheme-item" key={`${scheme.name}-${index}`}>
              <strong>{scheme.name}</strong>
              <p className="muted">
                {hi
                  ? scheme.description_hi || scheme.description
                  : scheme.description || scheme.description_hi}
              </p>
              {hi && !scheme.description_hi ? (
                <p className="muted">{t("schemeHindiUnavailable", language)}</p>
              ) : null}
              {scheme.scheme_page_url && isHttpUrl(scheme.scheme_page_url) ? (
                <a href={scheme.scheme_page_url} target="_blank" rel="noopener noreferrer">
                  {t("schemePage", language)}
                </a>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {kind && (evidence?.text || evidence?.screenshot_url) ? (
        <div className="evidence-box">
          <div className="evidence-head">
            <strong>{t(EVIDENCE_LABEL[kind] || "evidenceReported", language)}</strong>
            {evidence.text ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => copyText("evidence", evidence.text)}
              >
                {copiedKey === "evidence" ? (hi ? "कॉपी हुआ" : "Copied") : hi ? "कॉपी" : "Copy"}
              </button>
            ) : null}
          </div>
          {evidence.text ? <p className="mono">{evidence.text}</p> : <p className="muted">—</p>}
          {evidence.screenshot_url ? <p className="muted">{evidence.screenshot_url}</p> : null}
        </div>
      ) : null}

      {Array.isArray(result.links) && result.links.length ? (
        <div className="scheme-list">
          {result.links.map((link) => (
            <div className="scheme-item" key={link}>
              <a href={link} target="_blank" rel="noopener noreferrer">
                {link}
              </a>
            </div>
          ))}
        </div>
      ) : null}

      {result.needs_human_kind ? (
        <div className="banner banner-warn" style={{ marginTop: 12, flexDirection: "column", alignItems: "flex-start" }}>
          <strong>{t(HUMAN_ACTION_LABEL[result.needs_human_kind] || "couldNotFinish", language)}</strong>
          {isHttpUrl(result.human_action_url) ? (
            <a href={result.human_action_url} target="_blank" rel="noopener noreferrer">
              {t("openSiteManually", language)}
            </a>
          ) : null}
          <span className="muted" style={{ color: "inherit" }}>
            {t("manualHandoffLimit", language)}
          </span>
        </div>
      ) : null}

      {!canRetryWebsiteSearch ? (
        <p className="muted" style={{ marginTop: 12 }}>
          {t("notProof", language)}
        </p>
      ) : null}

      <div className="action-row">
        {result.offer_demo && onSwitchDemo ? (
          <button type="button" className="btn btn-primary" onClick={onSwitchDemo}>
            {t("switchToDemo", language)}
          </button>
        ) : null}
        {canRetryWebsiteSearch && onRetryWebsiteSearch ? (
          <button type="button" className="btn btn-primary" onClick={onRetryWebsiteSearch}>
            {t("retryWebsiteSearch", language)}
          </button>
        ) : null}
      </div>
    </section>
  );
}
