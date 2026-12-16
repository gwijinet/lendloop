import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { duration, nextSlot, overdue, conflict } from "../app/dates";
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2028-02-28T22:50:00Z"));
});
afterEach(() => vi.useRealTimers());
it("counts a same-day loan and a leap day inclusively", () => {
  expect(duration("2028-02-28", "2028-02-28")).toBe(1);
  expect(duration("2028-02-28", "2028-03-01")).toBe(3);
});
it("does not leave a gap across consecutive unsorted reservations", () => {
  expect(
    nextSlot(
      [
        { start: "2028-03-02", end: "2028-03-05" },
        { start: "2028-02-29", end: "2028-03-01" },
      ],
      3,
    ),
  ).toEqual({ start: "2028-03-06", end: "2028-03-08" });
});
it("uses today's remaining slot when tomorrow is reserved", () => {
  expect(nextSlot([{ start: "2028-02-29", end: "2028-03-02" }], 1)).toEqual({
    start: "2028-02-28",
    end: "2028-02-28",
  });
});
it("rejects touching endpoints while allowing the following day", () => {
  const range = [{ start: "2028-03-01", end: "2028-03-05" }];
  expect(conflict(range, "2028-03-05", "2028-03-07")).toBe(true);
  expect(conflict(range, "2028-03-06", "2028-03-07")).toBe(false);
});
it("treats a loan as overdue only after its return date", () => {
  const range = [{ start: "2028-02-26", end: "2028-02-28" }];
  expect(overdue(range)).toBe(false);
  vi.setSystemTime(new Date("2028-02-29T00:00:00Z"));
  expect(overdue(range)).toBe(true);
});
