import type { CSSProperties } from "react";
import emblemUrl from "../assets/intelz-mark.svg";

/** One shared, static emblem for the landing, app chrome and browser tab. */
export default function AllSeeingEye({ size = 300, className, style }: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return <img src={emblemUrl} alt="IntelZ mark" draggable={false} className={className} style={{ width: size, height: size, ...style }} />;
}
