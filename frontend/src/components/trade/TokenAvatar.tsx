"use client";

import { useState } from "react";
import { localTokenMark, tokenLogoSrc } from "@/lib/token-logo";
import { clsx } from "@/lib/format";

export function TokenAvatar(props: { symbol: string; label?: string; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = tokenLogoSrc(props.symbol, props.label);
  const mark = localTokenMark(props.symbol, props.label);
  const sizeClass = props.className ?? "h-7 w-7 text-[10px]";
  const showImage = Boolean(src) && failedSrc !== src;

  if (showImage && src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={src}
        src={src}
        alt=""
        className={clsx(
          "inline-block shrink-0 rounded-full object-contain bg-[#f3f5f8]",
          sizeClass,
        )}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={clsx(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight",
        sizeClass,
      )}
      style={{
        background: "#10131A",
        color: mark.color,
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.12)",
      }}
    >
      {mark.letters}
    </span>
  );
}

export function TokenChip(props: {
  symbol: string;
  label?: string;
  className?: string;
  avatarClassName?: string;
}) {
  const text = props.label || props.symbol;
  return (
    <span className={clsx("inline-flex min-w-0 items-center gap-2", props.className)}>
      <TokenAvatar
        symbol={props.symbol}
        label={text}
        className={props.avatarClassName ?? "h-6 w-6 text-[9px]"}
      />
      <span className="truncate font-semibold">{text}</span>
    </span>
  );
}
