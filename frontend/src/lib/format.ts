export function shortAddress(address?: string | null, size = 4): string {
  if (!address) return "Not connected";
  if (address.length < 12) return address;
  return `${address.slice(0, 2 + size)}…${address.slice(-size)}`;
}

export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatUsd(value: number, digits = 2): string {
  return `${formatNumber(value, digits)} USDT`;
}

/** Show at least the 0.001 tier so small fees are not rounded to 0.00. */
export function formatUsdPrecise(value: number, minDigits = 2, maxDigits = 8): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return formatUsd(0, minDigits);
  const abs = Math.abs(value);
  let digits = minDigits;
  if (abs < 1) {
    const needed = Math.ceil(-Math.log10(abs)) + 1;
    digits = Math.min(maxDigits, Math.max(3, minDigits, needed));
  }
  const body = abs.toLocaleString("en-US", {
    useGrouping: false,
    minimumFractionDigits: minDigits,
    maximumFractionDigits: digits,
  });
  const trimmed = body.includes(".")
    ? body.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.$/, "")
    : body;
  return `${value < 0 ? "-" : ""}${trimmed} USDT`;
}

/** Adaptive token decimals: values under 0.001 keep at least 6 digits. */
export function formatQuantityPrecise(value: number, minDigits = 2, maxDigits = 12): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  let digits = minDigits;
  if (abs < 0.001) {
    const needed = Math.ceil(-Math.log10(abs)) + 1;
    digits = Math.min(maxDigits, Math.max(6, minDigits, needed));
  } else if (abs < 1) {
    const needed = Math.ceil(-Math.log10(abs)) + 1;
    digits = Math.min(maxDigits, Math.max(3, minDigits, needed));
  }
  const body = abs.toLocaleString("en-US", {
    useGrouping: false,
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
  const trimmed = body.includes(".")
    ? body.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.$/, "")
    : body;
  return `${value < 0 ? "-" : ""}${trimmed}`;
}

export function formatPct(value: number, digits = 2, signed = true): string {
  if (!Number.isFinite(value)) return "—";
  const sign = signed && value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatBpsAsPct(bps: number, digits = 2): string {
  return `${(bps / 100).toFixed(digits)}%`;
}

export function clsx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Format tiny balances without trailing zeros or scientific notation. */
export function formatTokenAmount(value: string | number | bigint, maxDigits = 14): string {
  let n: number;
  if (typeof value === "bigint") n = Number(value);
  else if (typeof value === "string") n = Number(value);
  else n = value;
  if (!Number.isFinite(n)) return "—";
  if (n === 0) return "0";
  const formatted = n.toLocaleString("en-US", {
    useGrouping: false,
    maximumFractionDigits: maxDigits,
  });
  if (!formatted.includes(".")) return formatted;
  return formatted.replace(/\.?0+$/, "");
}
