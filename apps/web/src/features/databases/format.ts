import type { NumberFormat } from "@repo/shared";

export function formatNumber(value: number, format: NumberFormat | undefined, locale: string) {
  switch (format) {
    case "percent":
      return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
        value / 100,
      );
    case "eur":
    case "usd":
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: format.toUpperCase(),
      }).format(value);
    default:
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 10 }).format(value);
  }
}

export function formatDay(value: string, locale: string, options?: Intl.DateTimeFormatOptions) {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
    ...options,
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatDateValue(value: { start: string; end: string | null }, locale: string) {
  const start = formatDay(value.start, locale);
  return value.end ? `${start} → ${formatDay(value.end, locale)}` : start;
}
