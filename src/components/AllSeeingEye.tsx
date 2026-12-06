import type { CSSProperties } from "react";

/** Static, framed landing emblem. No cursor tracking or idle animation. */
export default function AllSeeingEye({ size = 300, className, style }: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={className} style={{ width: size, height: size, ...style }}>
      <svg viewBox="0 0 280 280" role="img" aria-label="Seeing Eye emblem" className="h-full w-full">
        <rect x="21" y="21" width="238" height="238" rx="14" fill="#080e19" fillOpacity="0.7" stroke="#34435c" strokeWidth="1" />
        <path d="M140 64 L222 211 H58 Z" fill="none" stroke="#91add5" strokeWidth="2" strokeLinejoin="round" />
        <path d="M96 156 Q140 119 184 156 Q140 193 96 156 Z" fill="none" stroke="#c9d6ee" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="140" cy="156" r="15" fill="none" stroke="#91add5" strokeWidth="1.5" />
        <circle cx="140" cy="156" r="6" fill="#c9d6ee" />
      </svg>
    </div>
  );
}
