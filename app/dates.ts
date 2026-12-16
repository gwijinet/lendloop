export const day = () => new Date().toISOString().slice(0, 10);
export const offset = (d: string, n: number) =>
  new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10);
export const duration = (s: string, e: string) =>
  1 + (Date.parse(e) - Date.parse(s)) / 86400000;
export type Range = { start: string; end: string };
export const conflict = (ranges: Range[], s: string, e: string) =>
  ranges.some((r) => r.start <= e && s <= r.end);
export const overdue = (ranges: Range[]) => ranges.some((r) => r.end < day());
export function nextSlot(ranges: Range[], length: number) {
  let start = day();
  for (const r of [...ranges].sort((a, b) => a.start.localeCompare(b.start))) {
    if (conflict([r], start, offset(start, length - 1)))
      start = offset(r.end, 1);
  }
  return { start, end: offset(start, length - 1) };
}
