import { resolvedLang, t } from "../utils/messages.js";

export default function ModeRibbon({ language, flow, onFlow }) {
  const hi = resolvedLang(language) === "hi";
  const modes = [
    { id: "demo", label: t("demo", language) },
    { id: "discovery", label: "myScheme" },
    { id: "web", label: t("anyWebsite", language) },
    { id: "auto", label: hi ? "ऑटो" : "Auto detect" },
  ];

  const isDemo = flow === "demo";

  return (
    <div className="mode-ribbon" role="region" aria-label={t("flow", language)}>
      <div className="mode-tabs" role="group" aria-label={t("flow", language)}>
        {modes.map((mode) => (
          <button
            key={mode.id}
            type="button"
            className="mode-tab"
            aria-pressed={flow === mode.id}
            onClick={() => onFlow(mode.id)}
          >
            {mode.label}
          </button>
        ))}
      </div>

      <div className="mode-safety-note">
        <span className={`badge ${isDemo ? "badge-demo" : "badge-readonly"}`}>
          {isDemo ? t("demoForm", language) : hi ? "केवल पढ़ें" : "READ-ONLY"}
        </span>
        <span>
          {isDemo
            ? hi
              ? "जमा करने से पहले दो बार अनुमति ज़रूरी"
              : "Requires two approvals before submit"
            : hi
              ? "कोई लॉगिन या फ़ॉर्म जमा नहीं होगा"
              : "No logins, forms, or submissions"}
        </span>
      </div>
    </div>
  );
}
