export function dateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
export const bytes = (value: number) => `${(value / 1024).toFixed(1)} KB`;

// Shift TWD to coins before rounding. Preserve large decimal strings without a Number conversion.
export function rounded(value?: string | number | null, toCoins = false) {
  if (value == null) return "—";
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(String(value));
  if (!match) return "—";
  const [, negative, whole, fraction = ""] = match;
  const digits = toCoins ? whole + (fraction[0] || "0") : whole;
  const magnitude = BigInt(digits) + (fraction[toCoins ? 1 : 0] >= "5" ? 1n : 0n);
  return (negative && magnitude !== 0n ? "−" : "") + magnitude.toLocaleString("zh-TW");
}
