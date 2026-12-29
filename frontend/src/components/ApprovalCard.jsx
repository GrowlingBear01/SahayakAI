import { useEffect, useState } from "react";
import { coerceEdits, fieldsWithKeys } from "../utils/approval.js";
import { resolvedLang, t } from "../utils/messages.js";

export default function ApprovalCard({
  language,
  approval,
  taskValues,
  busy,
  flowMismatch,
  onApprove,
  onEdit,
  onCancel,
}) {
  const [editing, setEditing] = useState(false);
  const fields = fieldsWithKeys(approval, taskValues);
  const [draft, setDraft] = useState({});

  useEffect(() => {
    setEditing(false);
    const next = {};
    for (const field of fields) next[field.key] = field.value ?? "";
    setDraft(next);
  }, [approval?.approval_id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!approval) return null;
  const hi = resolvedLang(language) === "hi";
  const submit = approval.approval_type === "submit";
  const action = hi
    ? approval.action_hi || approval.action_en
    : approval.action_en || approval.action_hi;
  const notice = hi
    ? approval.data_notice_hi || t("dataNoticeFallback", language)
    : approval.data_notice_en || t("dataNoticeFallback", language);
  const hasMismatch = submit && fields.some((field) => field.mismatch);

  return (
    <section
      className="card card-approval"
      aria-label={t(submit ? "submitApprovalTitle" : "startApprovalTitle", language)}
    >
      <div className="card-header">
        <div>
          <h2 className="card-title">
            {t(submit ? "submitApprovalTitle" : "startApprovalTitle", language)}
          </h2>
          <p className="card-subtitle">{action}</p>
        </div>
        <span className={`badge ${approval.site_kind === "demo" ? "badge-demo" : "badge-readonly"}`}>
          {approval.site_kind === "demo" ? t("demoForm", language) : t("realWebsite", language)}
        </span>
      </div>

      {flowMismatch ? (
        <div className="banner banner-error">
          <span>
            {t(
              approval.site_kind === "real" ? "flowMismatchDiscovery" : "flowMismatch",
              language,
            )}
          </span>
        </div>
      ) : null}

      <div className="banner banner-warn">
        <span>{notice}</span>
      </div>

      {fields.length ? (
        <div className="field-list">
          {fields.map((field) => (
            <label
              className="field-row"
              data-mismatch={field.mismatch ? "true" : "false"}
              key={field.key}
            >
              <span className="field-label">
                <span>{hi ? field.label_hi || field.label_en : field.label_en || field.label_hi}</span>
                {field.mismatch ? (
                  <span className="badge badge-danger">{hi ? "मिलान नहीं" : "Mismatch"}</span>
                ) : null}
              </span>
              {field.mismatch ? (
                <span className="muted" style={{ color: "var(--accent-danger)" }}>
                  {t("fieldMismatch", language)}
                </span>
              ) : null}
              {editing ? (
                <input
                  className="field-input"
                  value={draft[field.key] ?? ""}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, [field.key]: event.target.value }))
                  }
                />
              ) : (
                <span className="field-value">{String(field.value ?? "—")}</span>
              )}
            </label>
          ))}
        </div>
      ) : null}

      <div className="action-row">
        {editing ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => onEdit(coerceEdits(fields, draft))}
          >
            {t("saveEdits", language)}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || hasMismatch}
            onClick={() => onApprove(null)}
          >
            {t("approve", language)}
          </button>
        )}
        {fields.length ? (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => setEditing((prev) => !prev)}
          >
            {editing ? (hi ? "रद्द करें" : "Cancel edit") : t("edit", language)}
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
          {t("cancelApproval", language)}
        </button>
      </div>
    </section>
  );
}
