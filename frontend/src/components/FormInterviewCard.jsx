import { useState } from "react";
import { api } from "../services/api.js";
import { isHttpUrl } from "../utils/approval.js";

function validateFieldValue(field, rawValue, hi) {
  const val = String(rawValue || "").trim();
  if (!val) {
    return field.required
      ? hi
        ? "यह जानकारी ज़रूरी है।"
        : "This field is required."
      : null;
  }
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
    return hi ? "सही ईमेल पता लिखें।" : "Please enter a valid email address.";
  }
  if (field.type === "number" && !Number.isFinite(Number(val))) {
    return hi ? "कृपया संख्या लिखें।" : "Please enter a valid number.";
  }
  if (field.type === "tel" && val.replace(/\D/g, "").length < 7) {
    return hi ? "सही फ़ोन नंबर लिखें।" : "Please enter a valid phone number.";
  }
  return null;
}

export default function FormInterviewCard({
  session,
  hi = false,
  onAnswer,
  onBack,
  onEditField,
  onSkip,
  onCancel,
}) {
  const [draft, setDraft] = useState("");
  const [validationErr, setValidationErr] = useState(null);
  const [editingKey, setEditingKey] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [copied, setCopied] = useState(false);

  // Phase 3 — TinyFish fill + verification state
  const [filling, setFilling] = useState(false);
  const [fillResult, setFillResult] = useState(null);
  const [fillError, setFillError] = useState(null);

  if (!session || !Array.isArray(session.fields) || !session.fields.length) return null;

  const { fields, values, currentIndex, title, url, scan_method: scanMethod } = session;
  const done = currentIndex >= fields.length;
  const activeField = done ? null : fields[currentIndex];
  const isFirst = currentIndex === 0;

  const promptText = done
    ? hi
      ? "सभी जानकारी मिल गई। कृपया एक बार जाँच लें।"
      : "All fields collected. Review before filling."
    : isFirst
      ? hi
        ? `चलिए फ़ॉर्म भरते हैं। ${activeField.label}?`
        : `Let's fill this form. ${activeField.label}?`
      : `${activeField.label}?`;

  const submitCurrent = (event) => {
    event?.preventDefault();
    if (!activeField) return;
    const err = validateFieldValue(activeField, draft, hi);
    if (err) {
      setValidationErr(err);
      return;
    }
    const clean = draft.trim();
    setValidationErr(null);
    setDraft("");
    onAnswer(activeField.key, clean);
  };

  const copySummary = async () => {
    const text = fields
      .map((f) => `${f.label}: ${values[f.key] === "__skipped__" ? "(skipped)" : values[f.key] ?? ""}`)
      .join("\n");
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const approvedPayload = () => {
    const out = {};
    for (const f of fields) {
      const v = values[f.key];
      if (v === undefined || v === null || v === "__skipped__") continue;
      const s = String(v).trim();
      if (s) out[f.key] = s;
    }
    return out;
  };

  const handleTinyFishFill = async () => {
    const payload = approvedPayload();
    if (!Object.keys(payload).length) {
      setFillError(hi ? "भरने के लिए कोई मान नहीं है।" : "No filled values to send.");
      return;
    }
    setFilling(true);
    setFillError(null);
    setFillResult(null);
    try {
      const res = await api.fillForm(url, payload);
      setFillResult(res);
    } catch (err) {
      setFillError(
        err?.detail?.detail ||
          (hi ? "फ़ॉर्म भरा नहीं जा सका।" : "Could not fill the form in TinyFish."),
      );
    } finally {
      setFilling(false);
    }
  };

  const canFill = Object.keys(approvedPayload()).length > 0;

  return (
    <section
      className={`card ${done ? "card-approval" : ""}`}
      aria-label="Guided form interview"
    >
      <div className="card-header">
        <div>
          <span className="dispatch-issue">
            {done
              ? hi
                ? "SIGN-OFF REQUIRED · समीक्षा"
                : "SIGN-OFF REQUIRED · REVIEW"
              : `FORM INTERVIEW · ${currentIndex + 1}/${fields.length}`}
          </span>
          <h2 className="card-title">{title}</h2>
          <p className="card-subtitle mono">
            {scanMethod === "tinyfish" ? "Scanned via TinyFish" : "Scanned via HTML"}
          </p>
        </div>
        <span className={`badge ${done ? "badge-demo" : "badge-readonly"}`}>
          {done ? (hi ? "समीक्षा" : "REVIEW") : `${currentIndex}/${fields.length}`}
        </span>
      </div>

      {/* Zero-filler current prompt */}
      <div
        className="evidence-box"
        style={{
          marginBottom: 14,
          borderLeft: `3px solid ${done ? "var(--marigold)" : "var(--vermilion)"}`,
        }}
      >
        <strong style={{ fontSize: "1.08rem" }}>{promptText}</strong>
        {!done && activeField?.options?.length ? (
          <div className="action-row" style={{ marginTop: 8 }}>
            {activeField.options.slice(0, 8).map((opt) => (
              <button
                key={opt}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setValidationErr(null);
                  setDraft("");
                  onAnswer(activeField.key, opt);
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {!done ? (
        <form style={{ marginBottom: 14 }} onSubmit={submitCurrent}>
          <div className="action-row" style={{ marginTop: 0 }}>
            <input
              className="field-input"
              style={{ flex: 1, minWidth: 180 }}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (validationErr) setValidationErr(null);
              }}
              placeholder={
                activeField?.type === "number"
                  ? hi
                    ? "संख्या लिखें…"
                    : "Enter number…"
                  : hi
                    ? `${activeField?.label} लिखें…`
                    : `Type ${activeField?.label}…`
              }
              type={activeField?.type === "date" ? "date" : "text"}
              autoFocus
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!draft.trim()}>
              {hi ? "अगला" : "Next"}
            </button>
            {currentIndex > 0 && onBack ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setValidationErr(null);
                  setDraft("");
                  onBack();
                }}
              >
                {hi ? "पीछे" : "Back"}
              </button>
            ) : null}
            {!activeField?.required ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setValidationErr(null);
                  setDraft("");
                  onSkip(activeField.key);
                }}
              >
                {hi ? "छोड़ें" : "Skip"}
              </button>
            ) : null}
          </div>
          {validationErr ? (
            <p className="muted" style={{ color: "var(--vermilion)", marginTop: 6 }}>
              {validationErr}
            </p>
          ) : null}
        </form>
      ) : null}

      {/* Live Ruled Field Checklist */}
      <div className="field-list">
        {fields.map((field, idx) => {
          const val = values[field.key];
          const isAnswered = val !== undefined && val !== null;
          const isCurrent = idx === currentIndex && !done;
          const isEditing = editingKey === field.key;
          return (
            <div
              key={field.key}
              className="field-row"
              style={{ borderColor: isCurrent ? "var(--vermilion)" : undefined }}
            >
              <div className="field-label">
                <span>
                  {isAnswered ? "✓ " : isCurrent ? "→ " : "○ "}
                  {field.label}
                  {field.required ? " *" : ""}
                </span>
                {isAnswered && !isEditing ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: "1px 6px" }}
                    onClick={() => {
                      setEditingKey(field.key);
                      setEditValue(val === "__skipped__" ? "" : String(val));
                    }}
                  >
                    {hi ? "बदलें" : "Edit"}
                  </button>
                ) : null}
              </div>

              {isEditing ? (
                <div className="action-row" style={{ marginTop: 4 }}>
                  <input
                    className="field-input"
                    style={{ flex: 1 }}
                    value={editValue}
                    onChange={(event) => setEditValue(event.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={field.required && !editValue.trim()}
                    onClick={() => {
                      const err = validateFieldValue(field, editValue, hi);
                      if (err) {
                        setValidationErr(err);
                        return;
                      }
                      setValidationErr(null);
                      onEditField(field.key, editValue.trim() || "__skipped__");
                      setEditingKey(null);
                      setFillResult(null);
                    }}
                  >
                    {hi ? "सहेजें" : "Save"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEditingKey(null)}
                  >
                    {hi ? "रद्द" : "Cancel"}
                  </button>
                </div>
              ) : isAnswered ? (
                <span className="field-value">
                  {val === "__skipped__" ? (hi ? "(छोड़ा गया)" : "(skipped)") : String(val)}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Phase 3 — Verification Report */}
      {fillError ? (
        <div className="banner banner-error" style={{ marginTop: 12, marginBottom: 0 }}>
          <span>{fillError}</span>
        </div>
      ) : null}

      {fillResult ? (
        <div
          className="evidence-box"
          style={{
            marginTop: 14,
            borderLeft: `3px solid ${
              fillResult.status === "filled_verified" ? "var(--forest)" : "var(--marigold)"
            }`,
          }}
        >
          <div className="evidence-head">
            <strong>{fillResult.message}</strong>
            <span
              className={`badge ${
                fillResult.status === "filled_verified" ? "badge-verified" : "badge-demo"
              }`}
            >
              {fillResult.status.replaceAll("_", " ").toUpperCase()}
            </span>
          </div>

          {Array.isArray(fillResult.verification) && fillResult.verification.length ? (
            <div className="field-list" style={{ marginTop: 8 }}>
              {fillResult.verification.map((item) => (
                <div
                  key={item.key}
                  className="field-row"
                  data-mismatch={item.status === "mismatch" ? "true" : "false"}
                >
                  <div className="field-label">
                    <span>{item.key}</span>
                    <span
                      className={`badge ${
                        item.status === "matched"
                          ? "badge-verified"
                          : item.status === "mismatch"
                            ? "badge-danger"
                            : "badge-neutral"
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <span className="mono">
                    {item.status === "matched"
                      ? item.reported
                      : `expected: "${item.expected}" · reported: "${item.reported || "—"}"`}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {fillResult.streaming_url && isHttpUrl(fillResult.streaming_url) ? (
            <p className="muted" style={{ marginTop: 8 }}>
              <a href={fillResult.streaming_url} target="_blank" rel="noopener noreferrer">
                {hi ? "लाइव ब्राउज़र दृश्य खोलें" : "Open TinyFish live view"}
              </a>
            </p>
          ) : null}
        </div>
      ) : null}

      {done ? (
        <>
          <div className="banner banner-warn" style={{ marginTop: 14, marginBottom: 0 }}>
            <span>
              {hi
                ? "सुरक्षा नियम: TinyFish केवल फ़ॉर्म फ़ील्ड भरेगा — सबमिट कभी नहीं करेगा। OTP/CAPTCHA स्वयं पूरा करें।"
                : "Safety: TinyFish fills fields ONLY — it never clicks Submit. Complete any OTP/CAPTCHA and final submission yourself."}
            </span>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={filling || !canFill}
              onClick={handleTinyFishFill}
            >
              {filling
                ? hi
                  ? "TinyFish फ़ॉर्म भर रही है…"
                  : "Filling via TinyFish…"
                : hi
                  ? "अनुमति दें और TinyFish से भरें"
                  : "Approve & Fill via TinyFish"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={copySummary}>
              {copied ? (hi ? "कॉपी ✓" : "Copied ✓") : hi ? "सारांश कॉपी" : "Copy summary"}
            </button>
            {isHttpUrl(url) ? (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
              >
                {hi ? "फ़ॉर्म खोलें" : "Open form"}
              </a>
            ) : null}
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              {hi ? "बंद करें" : "Close"}
            </button>
          </div>
        </>
      ) : (
        <div className="action-row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            {hi ? "फ़ॉर्म रद्द करें" : "Cancel form"}
          </button>
        </div>
      )}
    </section>
  );
}
