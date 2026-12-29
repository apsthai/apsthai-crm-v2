"use client";

import { useState } from "react";
import { addDays, nextDays } from "@/lib/dates";
import { DatePick } from "./date-pick";

const look = (on: boolean) => `min-h-10 cursor-pointer rounded-lg border px-3 text-sm disabled:opacity-50 ${on ? "border-navy bg-navy font-medium text-white" : "border-slate-300 bg-white text-navy hover:border-navy"}`;

// When something has to be done: the same four choices everywhere. `value` is a date already saved, shown under "Pick a date".
export function WhenPick({ today, name = "due_date", value, onChange, label = "When" }:
  { today: string; name?: string; value?: string; onChange?: (iso: string) => void; label?: string }) {
  const days = nextDays(today);
  const [own, setOwn] = useState(!!value);
  const [date, setDate] = useState(value ?? addDays(today, 3));
  const set = (iso: string) => { setDate(iso); onChange?.(iso); };
  return (
    <span role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      {days.map((d) => {
        const on = !own && d.date === date;
        return <button key={d.label} type="button" aria-pressed={on} onClick={() => { setOwn(false); set(d.date); }} className={look(on)}>{d.label}</button>;
      })}
      <button type="button" aria-pressed={own} onClick={() => setOwn(true)} className={look(own)}>Pick a date</button>
      {own ? <DatePick name={name} defaultValue={date} label={label} onChange={set} /> : <input type="hidden" name={name} value={date} />}
    </span>
  );
}
