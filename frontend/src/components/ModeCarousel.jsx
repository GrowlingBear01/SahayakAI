import { useCallback, useRef } from "react";
import { resolvedLang, t } from "../utils/messages.js";

const MODES = [
  {
    id: "demo",
    badgeKey: "demoForm",
    badgeClass: "badge-demo",
    en: {
      title: "Demo Form",
      desc: "Two-step human approval with SQLite verification.",
    },
    hi: {
      title: "डेमो फ़ॉर्म",
      desc: "दो बार अनुमति और डेटाबेस पुष्टि के साथ सुरक्षित अभ्यास।",
    },
  },
  {
    id: "discovery",
    badgeEn: "READ-ONLY",
    badgeHi: "केवल पढ़ें",
    badgeClass: "badge-readonly",
    en: {
      title: "myScheme",
      desc: "Explore public scheme listings without logging in.",
    },
    hi: {
      title: "myScheme",
      desc: "बिना लॉगिन के सार्वजनिक योजना सूची देखें।",
    },
  },
  {
    id: "web",
    badgeEn: "READ-ONLY",
    badgeHi: "केवल पढ़ें",
    badgeClass: "badge-readonly",
    en: {
      title: "Public Web",
      desc: "Find a likely official site and ask questions safely.",
    },
    hi: {
      title: "सार्वजनिक वेब",
      desc: "संभावित आधिकारिक साइट चुनकर प्रश्न पूछें।",
    },
  },
  {
    id: "auto",
    badgeEn: "SMART",
    badgeHi: "ऑटो",
    badgeClass: "badge-neutral",
    en: {
      title: "Auto Detect",
      desc: "Let the planner match your request to a safe flow.",
    },
    hi: {
      title: "ऑटो चुनें",
      desc: "योजनाकार को सुरक्षित प्रवाह चुनने दें।",
    },
  },
];

const STEP_DEG = 360 / MODES.length;

export default function ModeCarousel({ language, flow, onFlow }) {
  const hi = resolvedLang(language) === "hi";
  const dragRef = useRef({ startX: 0, active: false });

  const activeIndex = Math.max(
    0,
    MODES.findIndex((mode) => mode.id === flow),
  );
  const rotation = -activeIndex * STEP_DEG;

  const step = useCallback(
    (delta) => {
      const next = (activeIndex + delta + MODES.length) % MODES.length;
      onFlow(MODES[next].id);
    },
    [activeIndex, onFlow],
  );

  const onKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  };

  const onPointerDown = (event) => {
    dragRef.current = { startX: event.clientX, active: true };
  };

  const onPointerUp = (event) => {
    if (!dragRef.current.active) return;
    const dx = event.clientX - dragRef.current.startX;
    dragRef.current.active = false;
    if (Math.abs(dx) > 40) {
      step(dx < 0 ? 1 : -1);
    }
  };

  return (
    <div
      className="ring-stage"
      role="region"
      aria-roledescription="carousel"
      aria-label={t("flow", language)}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <div className="ring-viewport">
        <div
          className="ring-cylinder"
          style={{ transform: `translateZ(-210px) rotateY(${rotation}deg)` }}
        >
          {MODES.map((mode, index) => {
            const selected = index === activeIndex;
            const copy = hi ? mode.hi : mode.en;
            const badge = mode.badgeKey
              ? t(mode.badgeKey, language)
              : hi
                ? mode.badgeHi
                : mode.badgeEn;
            const angle = index * STEP_DEG;
            return (
              <button
                key={mode.id}
                type="button"
                className="ring-card"
                data-selected={selected ? "true" : "false"}
                aria-pressed={selected}
                style={{
                  transform: `rotateY(${angle}deg) translateZ(210px)`,
                }}
                onClick={() => onFlow(mode.id)}
              >
                <div className="ring-card-top">
                  <span className="ring-index mono">0{index + 1}</span>
                  <span className={`badge ${mode.badgeClass}`}>{badge}</span>
                </div>
                <strong className="ring-card-title">{copy.title}</strong>
                <span className="ring-card-desc">{copy.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="ring-controls">
        <button
          type="button"
          className="btn btn-glass btn-sm"
          onClick={() => step(-1)}
          aria-label="Previous mode"
        >
          ←
        </button>
        <div className="ring-dots" role="tablist" aria-label="Workflow modes">
          {MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              role="tab"
              aria-selected={mode.id === flow}
              className="ring-dot"
              data-active={mode.id === flow ? "true" : "false"}
              onClick={() => onFlow(mode.id)}
            >
              <span>{hi ? mode.hi.title : mode.en.title}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-glass btn-sm"
          onClick={() => step(1)}
          aria-label="Next mode"
        >
          →
        </button>
      </div>
    </div>
  );
}
