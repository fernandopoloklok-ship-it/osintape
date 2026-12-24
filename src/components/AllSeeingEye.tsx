import type { CSSProperties } from "react";
import emblemUrl from "../assets/openaggregate-mark.svg";

/** Shared OpenAggregate emblem used throughout the landing page and workspace. */
export default function AllSeeingEye({ size = 300, className, style }: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return <img src={emblemUrl} alt="OpenAggregate mark" draggable={false} className={className} style={{ width: size, height: size, ...style }} />;
}
