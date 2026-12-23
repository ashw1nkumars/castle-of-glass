import { useEffect, useId, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { token } from "./tokens";

export type OrbState = "idle" | "thinking" | "loading" | "off";

/** A small iridescent orb: spins faster while the model computes, pulses while loading. */
export function Orb({ state, size = 28 }: { state: OrbState; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(state);
  useEffect(() => {
    target.current = state;
  }, [state]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = size * dpr;
    el.height = size * dpr;
    ctx.scale(dpr, dpr);
    const colors = [token("--orb-a"), token("--orb-b"), token("--orb-c")];
    const glow = token("--accent-glow");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let angle = 0.6;
    let speed = 0.5;
    let t = 0;
    let last = performance.now();
    let raf = 0;

    const draw = (pulse: number, dim: boolean) => {
      const c = size / 2;
      const r = c - 3;
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(c, c);
      ctx.scale(pulse, pulse);
      ctx.translate(-c, -c);
      ctx.globalAlpha = dim ? 0.35 : 1;
      ctx.shadowColor = glow;
      ctx.shadowBlur = 6;
      const g = ctx.createConicGradient(angle, c, c);
      g.addColorStop(0, colors[0]);
      g.addColorStop(0.33, colors[1]);
      g.addColorStop(0.66, colors[2]);
      g.addColorStop(1, colors[0]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      const shade = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.1, c, c, r);
      shade.addColorStop(0, "rgba(255,255,255,0.7)");
      shade.addColorStop(0.45, "rgba(255,255,255,0.08)");
      shade.addColorStop(1, "rgba(5,7,10,0.5)");
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const s = target.current;
      const want = s === "thinking" ? 7 : s === "loading" ? 1.8 : s === "off" ? 0 : 0.45;
      speed += (want - speed) * (1 - Math.exp(-4 * dt));
      angle += speed * dt;
      const pulse = s === "loading" ? 1 + 0.08 * Math.sin(t * 5) : 1;
      draw(pulse, s === "off");
      raf = requestAnimationFrame(frame);
    };

    if (still.matches) {
      draw(1, target.current === "off");
    } else {
      raf = requestAnimationFrame(frame);
    }
    return () => cancelAnimationFrame(raf);
  }, [size]);

  // reduced motion: redraw a still frame when the state changes
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    ctx.globalAlpha = state === "off" ? 0.35 : 1;
    el.style.opacity = state === "off" ? "0.35" : "1";
  }, [state]);

  return <canvas ref={canvas} className="orb" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch-label">{label}</span>
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
      <span className="switch-state">{checked ? "on" : "off"}</span>
    </button>
  );
}

export interface Option<T extends string | number> {
  value: T;
  label: string;
}

/** Glass segmented control with a thumb that slides on transform. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
  valueText,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (next: T) => void;
  disabled?: boolean;
  valueText?: ReactNode;
}) {
  const id = useId();
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div className="segmented-field">
      <div className="field-label" id={id}>
        <span>{label}</span>
        {valueText !== undefined && <span className="field-value">{valueText}</span>}
      </div>
      <div className="segmented" role="radiogroup" aria-labelledby={id} onKeyDown={onKey} data-disabled={disabled || undefined}>
        <span
          className="segmented-thumb"
          aria-hidden="true"
          style={{ "--n": options.length, transform: `translateX(${index * 100}%)` } as CSSProperties}
        />
        {options.map((o, i) => (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={i === index}
            tabIndex={i === index ? 0 : -1}
            disabled={disabled}
            className="segment"
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function GithubIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" />
    </svg>
  );
}

export function ChevronIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10l4-4 4 4" />
    </svg>
  );
}
