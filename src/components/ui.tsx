import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";
import { cn } from "../utils/cn";
import { seedRand } from "../lib/engine";
import openaggregateMarkUrl from "../assets/openaggregate-mark.svg";

export const seeingEyeLogoUrl = openaggregateMarkUrl;

/* ---------- flat button, cut corners ---------- */
export function Btn({ children, onClick, kind = "ghost", className, disabled, title, type }: {
  children: ReactNode; onClick?: () => void;
  kind?: "solid" | "ghost" | "line" | "danger" | "green" | "fed";
  className?: string; disabled?: boolean; title?: string; type?: "button" | "submit";
}) {
  return (
    <button
      type={type ?? "button"} title={title} disabled={disabled} onClick={onClick}
      className={cn(
        "intelz-control focusable inline-flex items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-medium transition-colors duration-150 select-none",
        "disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer",
        kind === "solid" && "bg-[#a8a8a8] text-black hover:bg-[#c4c4c4] px-3.5 h-8",
        kind === "fed" && "bg-[#a8a8a8] text-black hover:bg-[#c4c4c4] px-3.5 h-8 shadow-[0_0_0_1px_rgba(168,168,168,0.45)]",
        kind === "ghost" && "text-ink-300 hover:text-ink-100 hover:bg-ink-750 px-2.5 h-8",
        kind === "line" && "border border-ink-600 text-ink-200 hover:border-ink-500 hover:text-ink-100 bg-ink-850/60 px-3.5 h-8",
        kind === "danger" && "border border-danger/30 text-danger hover:bg-danger/10 px-3.5 h-8",
        kind === "green" && "border border-blood/40 text-blood hover:bg-blood/10 px-3.5 h-8",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ---------- panel ---------- */
export function Panel({ children, className, pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <div className={cn("intelz-panel rounded-xl border border-ink-700 bg-ink-850/85 backdrop-blur-sm", pad && "p-4", className)}>
      {children}
    </div>
  );
}

export function PanelTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-400">{children}</div>
      {right}
    </div>
  );
}

/* ---------- status ---------- */
export function Dot({ status, className }: { status: "ok" | "warn" | "err" | "run" | "idle"; className?: string }) {
  return (
    <span className={cn(
      "inline-block size-1.5 shrink-0",
      status === "ok" && "bg-signal",
      status === "warn" && "bg-amberish",
      status === "err" && "bg-danger",
      status === "run" && "bg-ink-200",
      status === "idle" && "bg-ink-500",
      className,
    )} />
  );
}

export function Tag({ children, tone = "dim", className }: { children: ReactNode; tone?: "dim" | "green" | "amber" | "red" | "blue" | "viol"; className?: string }) {
  return (
    <span className={cn(
      "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] tracking-wide border",
      tone === "dim" && "border-ink-600 text-ink-300 bg-ink-800",
      tone === "green" && "border-signal/25 text-signal bg-signal/5",
      tone === "amber" && "border-amberish/25 text-amberish bg-amberish/5",
      tone === "red" && "border-blood/40 text-blood bg-blood/5",
      tone === "blue" && "border-cyanyl/25 text-cyanyl bg-cyanyl/5",
      tone === "viol" && "border-viol/25 text-viol bg-viol/5",
      className,
    )}>{children}</span>
  );
}

/* ---------- inputs ---------- */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <div className="flex items-baseline justify-between mb-1.5">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-400">{label}</span>
        {hint && <span className="text-[10.5px] text-ink-500">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

export const inputCls = "focusable w-full rounded-lg border border-ink-600 bg-ink-900 px-3 h-9 text-[13px] text-ink-100 placeholder:text-ink-500 transition-colors hover:border-blood/50 focus:border-blood focus:ring-1 focus:ring-blood/40";

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (b: boolean) => void; label?: string }) {
  return (
    <button
      type="button" onClick={() => onChange(!on)}
      className="intelz-control focusable flex items-center gap-2.5 cursor-pointer group"
    >
      <span className={cn(
        "relative w-8 h-[18px] rounded-full border transition-colors duration-150",
        on ? "bg-signal/20 border-signal/40" : "bg-ink-750 border-ink-600",
      )}>
        <span className={cn(
          "absolute top-[2px] size-3 rounded-full transition-all duration-150",
          on ? "left-[16px] bg-signal" : "left-[2px] bg-ink-400",
        )} />
      </span>
      {label && <span className="text-[12.5px] text-ink-200 group-hover:text-ink-100">{label}</span>}
    </button>
  );
}

export function Seg<T extends string>({ value, onChange, options, size = "sm" }: {
  value: T; onChange: (v: T) => void; options: Array<{ v: T; label: ReactNode }>; size?: "sm" | "xs";
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-ink-600 bg-ink-900 p-0.5 gap-0.5">
      {options.map((o) => (
        <button
          key={o.v} type="button" onClick={() => onChange(o.v)}
          className={cn(
            "intelz-control focusable rounded-md font-medium transition-colors cursor-pointer",
            size === "sm" ? "px-2.5 h-7 text-[12px]" : "px-2 h-6 text-[11px]",
            value === o.v ? "bg-ink-700 text-ink-100" : "text-ink-400 hover:text-ink-200",
          )}
        >{o.label}</button>
      ))}
    </div>
  );
}

/* ---------- copy ---------- */
export function CopyBtn({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button" title="Copy"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className={cn("intelz-control focusable shrink-0 text-ink-500 hover:text-ink-200 transition-colors cursor-pointer", className)}
    >
      {done ? <Check size={12} className="text-signal" /> : <Copy size={12} />}
    </button>
  );
}

/* ---------- key/value rows ---------- */
export function KV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-3 py-[5px] border-b border-dotted border-ink-700 last:border-0 group">
      <span className="w-[118px] shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-500 pt-[3px]">{k}</span>
      <span className={cn("flex-1 min-w-0 text-[12px] text-ink-200 break-words", mono && "font-mono text-[11.5px]")}>{v}</span>
      <CopyBtn text={v} className="opacity-0 group-hover:opacity-100 mt-0.5" />
    </div>
  );
}

/* ---------- modal ---------- */
export function Modal({ open, onClose, title, children, wide }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75 anim-fade" onClick={onClose} />
      <div className={cn("relative anim-card rounded-3xl border border-ink-700 bg-ink-900 shadow-2xl shadow-black/70 w-full", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="flex items-center justify-between px-6 h-14 border-b border-ink-800">
          <div className="text-[14px] font-semibold text-white">{title}</div>
          <button onClick={onClose} className="focusable grid size-8 place-items-center rounded-full text-ink-400 transition-colors hover:bg-ink-800 hover:text-ink-100 cursor-pointer"><X size={15} /></button>
        </div>
        <div className="p-5 max-h-[70vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/* ---------- empty state ---------- */
export function Empty({ icon, title, sub }: { icon: ReactNode; title: string; sub?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center">
      <div className="mb-3.5 grid size-12 place-items-center rounded-full border border-ink-700 bg-ink-850 text-ink-400">{icon}</div>
      <div className="text-[14px] text-white font-semibold">{title}</div>
      {sub && <div className="text-[12px] text-ink-400 mt-1.5">{sub}</div>}
    </div>
  );
}

/* ---------- identicon avatar ---------- */
export function Identicon({ seed, size = 28, className }: { seed: string; size?: number; className?: string }) {
  const r = seedRand("avatar::" + seed);
  const cells: boolean[] = [];
  for (let i = 0; i < 15; i++) cells.push(r() > 0.5);
  const rects: ReactNode[] = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if (cells[y * 3 + x]) {
        rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} />);
        if (x < 2) rects.push(<rect key={`m${x}-${y}`} x={4 - x} y={y} width={1} height={1} />);
      }
    }
  }
  return (
    <div className={cn("rounded-lg bg-ink-700 border border-ink-600 overflow-hidden shrink-0", className)} style={{ width: size, height: size }}>
      <svg viewBox="-0.7 -0.7 6.4 6.4" width={size} height={size} className="fill-ink-200">{rects}</svg>
    </div>
  );
}

/* ---------- brand glyphs ---------- */
export function DiscordGlyph({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M20.32 4.37a19.8 19.8 0 0 0-4.93-1.51 13.8 13.8 0 0 0-.64 1.28 18.3 18.3 0 0 0-5.5 0 12.6 12.6 0 0 0-.64-1.28c-1.71.29-3.37.8-4.93 1.51A20.3 20.3 0 0 0 .1 18.06a19.9 19.9 0 0 0 6.07 3.03c.49-.66.93-1.37 1.3-2.1a12.9 12.9 0 0 1-2.05-.98c.17-.12.34-.25.5-.38a14.2 14.2 0 0 0 12.16 0c.16.13.33.26.5.38-.65.38-1.34.71-2.05.98.37.73.81 1.44 1.3 2.1a19.8 19.8 0 0 0 6.07-3.03 20.2 20.2 0 0 0-3.58-13.69ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42s.95-2.42 2.16-2.42c1.21 0 2.18 1.09 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Zm7.96 0c-1.18 0-2.16-1.08-2.16-2.42s.95-2.42 2.16-2.42c1.21 0 2.18 1.09 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}
export function RobloxGlyph({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M5.1 1 1 18.9 18.9 23 23 5.1 5.1 1Zm7.33 8.44 4.13 1.1-1.1 4.02-4.02-1.1 1-4.02Z" />
    </svg>
  );
}
export function TikTokGlyph({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 1 1-2.59-2.59c.27 0 .53.04.78.12V9.77a5.76 5.76 0 0 0-.78-.06 5.66 5.66 0 1 0 5.66 5.66V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3a4.28 4.28 0 0 1-3.22-1.48Z" />
    </svg>
  );
}
export function RedditGlyph({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M14.5 15.41c.08.09.08.22 0 .3-.65.65-1.89.7-2.5.7-.61 0-1.85-.05-2.5-.7a.21.21 0 0 1 0-.3.22.22 0 0 1 .31 0c.41.41 1.29.56 2.19.56.9 0 1.78-.15 2.19-.56a.22.22 0 0 1 .31 0Zm-3.75-2.66a.94.94 0 1 0-1.88 0 .94.94 0 0 0 1.88 0Zm4.44-.94a.94.94 0 1 0 0 1.88.94.94 0 0 0 0-1.88ZM24 12c0 6.63-5.37 12-12 12S0 18.63 0 12 5.37 0 12 0s12 5.37 12 12Zm-5-.13a1.75 1.75 0 0 0-2.96-1.26 8.52 8.52 0 0 0-4.63-1.47l.79-3.7 2.56.54a1.25 1.25 0 1 0 .13-.61l-2.86-.61a.31.31 0 0 0-.37.24l-.88 4.14a8.55 8.55 0 0 0-4.69 1.47 1.75 1.75 0 1 0-1.93 2.87c-.02.17-.03.35-.03.52 0 2.67 3.11 4.83 6.94 4.83s6.94-2.16 6.94-4.83c0-.17-.01-.34-.04-.51.61-.28 1.03-.9 1.03-1.62Z" />
    </svg>
  );
}
export function GithubGlyph({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M12 .3a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.33-1.76-1.33-1.76-1.09-.75.08-.73.08-.73 1.2.08 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1 .1-.78.42-1.31.76-1.61-2.66-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.11-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.65 1.66.24 2.88.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.61-2.81 5.63-5.49 5.92.43.38.82 1.11.82 2.24v3.32c0 .32.21.7.82.58A12 12 0 0 0 12 .3Z" />
    </svg>
  );
}

export function GoogleGlyph({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className}>
      <path fill="#7f7f7f" d="M23.06 12.25c0-.85-.08-1.67-.22-2.45H12v4.64h6.2a5.3 5.3 0 0 1-2.3 3.48v2.9h3.72c2.18-2 3.44-4.96 3.44-8.57z" />
      <path fill="#898989" d="M12 24c3.11 0 5.72-1.03 7.62-2.79l-3.72-2.9c-1.03.69-2.35 1.1-3.9 1.1-3 0-5.54-2.03-6.45-4.75H1.7v2.98A11.99 11.99 0 0 0 12 24z" />
      <path fill="#bcbcbc" d="M5.55 14.66a7.2 7.2 0 0 1 0-4.6V7.08H1.7a12 12 0 0 0 0 10.56l3.85-2.98z" />
      <path fill="#656565" d="M12 4.75c1.69 0 3.21.58 4.4 1.72l3.3-3.3C17.72 1.2 15.11 0 12 0 7.36 0 3.36 2.67 1.7 6.58l3.85 2.98C6.46 6.78 9 4.75 12 4.75z" />
    </svg>
  );
}

/* ---------- OpenAggregate wordmark ---------- */
export function Wordmark({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      <img src={openaggregateMarkUrl} alt="" aria-hidden="true" className="intelz-mark-image size-9 shrink-0 rounded-lg object-cover" />
      {!compact && <span className="font-disp font-semibold tracking-tight text-[15px] text-ink-100">OpenAggregate</span>}
    </div>
  );
}

/* ---------- scroll-to-bottom helper ---------- */
export function useAutoScroll(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [dep]);
  return ref;
}