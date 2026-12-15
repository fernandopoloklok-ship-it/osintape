import type { CSSProperties } from "react";
import emblemUrl from "../assets/seeing-eye.svg";

/** One shared, static emblem for the landing, app chrome and browser tab. */
export default function AllSeeingEye({ size = 300, className, style }: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return <img src={emblemUrl} alt="party.leakz emblem" draggable={false} className={className} style={{ width: size, height: size, ...style }} />;
}
