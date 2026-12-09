"use client";

import { useMemo } from "react";

const PALETTE = [
  "#5B8CFF",
  "#7AA2FF",
  "#3EE08A",
  "#5ED0C0",
  "#8B9DC3",
  "#A78BFA",
  "#60A5FA",
  "#34D399",
  "#94A3B8",
  "#818CF8",
];

export type AllocationSlice = {
  key: string;
  label: string;
  bps: number;
};

export function AllocationRing(props: {
  slices: AllocationSlice[];
  size?: number;
  centerLabel: string;
  centerSub?: string;
  tone?: "ok" | "warn" | "idle";
}) {
  const size = props.size ?? 148;
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const total = props.slices.reduce((s, x) => s + x.bps, 0) || 1;

  const arcs = useMemo(() => {
    let offset = 0;
    return props.slices.map((slice, i) => {
      const len = (slice.bps / total) * c;
      const dash = `${len} ${Math.max(0, c - len)}`;
      const rot = (offset / c) * 360 - 90;
      offset += len;
      return { ...slice, dash, rot, color: PALETTE[i % PALETTE.length] };
    });
  }, [props.slices, c, total]);

  const ringColor =
    props.tone === "ok" ? "rgba(62, 224, 138, 0.35)" : props.tone === "warn" ? "rgba(251, 191, 36, 0.35)" : "rgba(91, 140, 255, 0.2)";

  return (
    <div className="sf-ai-alloc relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="sf-ai-alloc-svg">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ringColor} strokeWidth={stroke} />
        {arcs.length === 0 ? null : arcs.map((a) => (
          <circle
            key={a.key}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={a.color}
            strokeWidth={stroke}
            strokeDasharray={a.dash}
            strokeLinecap="butt"
            transform={`rotate(${a.rot} ${size / 2} ${size / 2})`}
            className="sf-ai-alloc-arc"
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="sf-display text-[18px] font-semibold tabular-nums leading-none tracking-tight text-text sm:text-[20px]">
          {props.centerLabel}
        </div>
        {props.centerSub ? <div className="mt-1 text-[10.5px] font-medium text-dim">{props.centerSub}</div> : null}
      </div>
    </div>
  );
}

export function allocationColor(index: number): string {
  return PALETTE[index % PALETTE.length];
}
