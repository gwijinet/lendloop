"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { day, offset, conflict, type Range } from "./dates";
const label = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(date).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
export function Availability({
  ranges,
  start,
  end,
  onChange,
}: {
  ranges: Range[];
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
}) {
  const [weeks, shift] = useState(0);
  const first = offset(day(), weeks * 7);
  const last = offset(first, 13);
  const choosingEnd = !!start && !end;
  return (
    <div className="calendar" role="group" aria-label="Availability calendar">
      <div className="period">
        <button
          type="button"
          aria-label="Previous week"
          disabled={!weeks}
          onClick={() => shift(weeks - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <b aria-live="polite">
          {label(first, {
            day: "numeric",
            month: "short",
            ...(first.slice(0, 4) !== last.slice(0, 4)
              ? { year: "numeric" }
              : {}),
          })}{" "}
          – {label(last, { day: "numeric", month: "short", year: "numeric" })}
        </b>
        <button
          type="button"
          aria-label="Next week"
          onClick={() => shift(weeks + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="days">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i}>{label(offset(first, i), { weekday: "short" })}</span>
        ))}
        {Array.from({ length: 14 }, (_, i) => {
          const date = offset(first, i),
            booked = conflict(ranges, date, date);
          const blocked =
            choosingEnd && date >= start && conflict(ranges, start, date);
          const selected = !!start && date >= start && date <= (end || start);
          const full = label(date, { dateStyle: "full" });
          return (
            <button
              type="button"
              key={date}
              aria-label={
                full +
                (booked ? ", booked" : blocked ? ", crosses a booking" : "")
              }
              aria-pressed={selected}
              aria-current={date === day() ? "date" : undefined}
              disabled={booked || blocked}
              onClick={() =>
                choosingEnd && date >= start
                  ? onChange(start, date)
                  : onChange(date, "")
              }
            >
              {Number(date.slice(-2))}
            </button>
          );
        })}
      </div>
      <div className="hint date-hint">
        <span>
          {choosingEnd
            ? "Pick a return day. Tap the same day for a one-day loan."
            : start && end
              ? "Dates selected. Pick a day to start again."
              : "Choose a pickup day or use a shortcut."}
        </span>
        {(start || end) && (
          <button
            type="button"
            className="clear-days"
            onClick={() => onChange("", "")}
          >
            Clear dates
          </button>
        )}
      </div>
    </div>
  );
}
