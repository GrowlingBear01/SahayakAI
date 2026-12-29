import { useEffect, useRef } from "react";

export default function TextPressure({
  text = "SahayakAI",
  className = "",
  radius = 220,
}) {
  const wrapRef = useRef(null);
  const charRefs = useRef([]);
  const centersRef = useRef([]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return undefined;

    const measure = () => {
      centersRef.current = charRefs.current.map((el) => {
        if (!el) return { x: 0, y: 0 };
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      });
    };
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });

    const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 3 };
    const smooth = { x: pointer.x, y: pointer.y };

    const onMove = (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let raf = 0;
    const tick = () => {
      if (!document.hidden) {
        smooth.x += (pointer.x - smooth.x) * 0.14;
        smooth.y += (pointer.y - smooth.y) * 0.14;
        const centers = centersRef.current;
        for (let i = 0; i < charRefs.current.length; i += 1) {
          const el = charRefs.current[i];
          const c = centers[i];
          if (!el || !c) continue;
          const dist = Math.hypot(smooth.x - c.x, smooth.y - c.y);
          const raw = Math.max(0, 1 - dist / radius);
          const t = raw * raw * (3 - 2 * raw); // smoothstep
          const wght = Math.round(450 + t * 450);
          const wdth = Math.round(92 + t * 28);
          const scaleY = 1 + t * 0.08;
          el.style.fontVariationSettings = `"wght" ${wght}, "wdth" ${wdth}`;
          el.style.transform = `scaleY(${scaleY.toFixed(3)})`;
          el.style.opacity = (0.86 + t * 0.14).toFixed(3);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("pointermove", onMove);
    };
  }, [radius, text]);

  return (
    <h1 ref={wrapRef} className={`pressure-title ${className}`} aria-label={text}>
      {Array.from(text).map((char, index) => (
        <span
          key={`${char}-${index}`}
          ref={(el) => {
            charRefs.current[index] = el;
          }}
          className="pressure-char"
          aria-hidden="true"
        >
          {char === " " ? "\u00A0" : char}
        </span>
      ))}
    </h1>
  );
}
