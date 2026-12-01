export type YearMonth = { year: number; month: number };

/**
 * The month the self owner Income page shows (QA 1 Dec 2026): the one picked while the list still has it, else the
 * starting month, else the newest. Kept as a year and month, so a list that changes (demo months, then the real ones)
 * never leaves the page on a month its arrows and dropdown do not know.
 */
export function shownMonthIndex(months: YearMonth[], picked: YearMonth | null, initial?: YearMonth): number {
  const find = (m: YearMonth | null | undefined) => (m ? months.findIndex((x) => x.year === m.year && x.month === m.month) : -1);
  const at = find(picked);
  if (at >= 0) return at;
  const start = find(initial);
  return start >= 0 ? start : Math.max(0, months.length - 1);
}
