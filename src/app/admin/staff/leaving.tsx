"use client";

import { useState } from "react";
import { btn, formEnd } from "@/components/buttons";
import { DatePick } from "@/components/date-pick";
import { inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { fmtDate } from "@/lib/dates";
import { moveOpenWork, saveLeaving } from "./staff-actions";

export type LeavingInfo = {
  leaving_date: string | null; lists: string[]; cases: number; tasks: number;
  payouts: { id: string; pay_date: string; status: string; amount: number }[];
};
const ghost = btn;
const baht = (n: number) => `฿${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const Row = ({ a, b }: { a: string; b: React.ReactNode }) => (
  <div className="flex justify-between gap-3 border-b border-slate-100 py-2"><span>{a}</span><span className="text-right">{b}</span></div>
);

// What a leaving date does, shown before it is saved.
export function Leaving({ id, name, info, today, takers }:
  { id: string; name: string; info: LeavingInfo; today: string; takers: { id: string; codename: string }[] }) {
  const [date, setDate] = useState<string | null>(info.leaving_date);
  const [to, setTo] = useState("");
  const [sure, setSure] = useState(false);
  const open = [info.cases && plural(info.cases, "open case"), info.tasks && plural(info.tasks, "task")].filter(Boolean).join(" and ");
  const left = !!info.leaving_date && info.leaving_date <= today;
  const taker = takers.find((t) => t.id === to)?.codename;

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <div>
        <h3 className="font-semibold text-slate-900">Leaving</h3>
        <p className="mt-0.5 text-[13px] text-slate-500">The first day the person no longer works. Anything not yet paid on this date is not paid, as in the work contract.</p>
      </div>
      {date === null ? (
        <div><button type="button" data-edit onClick={() => setDate(today)} className={ghost}>Set a leaving date</button></div>
      ) : (
        <>
          <form action={saveLeaving} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={id} />
            <DatePick name="leaving_date" defaultValue={date} label="Leaving date" onChange={setDate} />
            <span className={`${formEnd} ml-auto`}>
              {!info.leaving_date && <button type="button" onClick={() => setDate(null)} className={ghost}>Cancel</button>}
              <Submit>{info.leaving_date ? "Save changes" : "Save leaving date"}</Submit>
            </span>
          </form>
          <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            <div>
              <h4 className="mb-1 font-semibold text-slate-900">What happens on {fmtDate(date)}</h4>
              <Row a="Login" b="Stops working" />
              <Row a="Usual teams and lists" b={info.lists.length ? `Taken off ${info.lists.join(", ")}` : "Not on any"} />
              <Row a="New cases and tasks" b="Cannot be assigned" />
            </div>
            <div>
              <h4 className="mb-1 font-semibold text-slate-900">Payouts</h4>
              {info.payouts.map((p) => (
                <Row key={p.id} a={`Pay day ${fmtDate(p.pay_date)}`} b={p.status === "paid" ? <b>Paid {baht(p.amount)}</b>
                  : p.pay_date >= date ? <span className="text-brand-red">Not paid ({baht(p.amount)})</span> : <b>To be paid {baht(p.amount)}</b>} />
              ))}
              {!info.payouts.length && <p className="py-2 text-slate-500">No payouts waiting.</p>}
            </div>
          </div>
        </>
      )}
      {date !== null && open && (
        <form action={moveOpenWork} className="flex flex-col gap-3 rounded-lg bg-amber-50 px-4 py-3 text-amber-900">
          <span>{open} still {info.cases + info.tasks === 1 ? "belongs" : "belong"} to {name}. {left ? "Choose who takes them." : "Choose who takes them before the leaving date."}</span>
          <input type="hidden" name="id" value={id} />
          <div className="flex flex-wrap items-center gap-2">
            <select name="to" aria-label="Who takes them" value={to} onChange={(e) => { setTo(e.target.value); setSure(false); }} className={`${inputCls} !w-auto text-slate-900`}>
              <option value="">Choose a person</option>{takers.map((t) => <option key={t.id} value={t.id}>{t.codename}</option>)}
            </select>
            {!sure ? <button type="button" data-edit disabled={!to} onClick={() => setSure(true)} className={`${ghost} disabled:opacity-50`}>Move cases and tasks</button> : (
              <><span>Move {open} to {taker} now?</span><Submit>Yes, move</Submit><button type="button" onClick={() => setSure(false)} className={ghost}>No</button></>
            )}
          </div>
        </form>
      )}
      {info.leaving_date && (
        <form action={saveLeaving} className="border-t border-slate-100 pt-3">
          <input type="hidden" name="id" value={id} />
          <Submit variant="ghost">{left ? "Remove the leaving date (works here again)" : "Remove the leaving date"}</Submit>
        </form>
      )}
    </div>
  );
}
