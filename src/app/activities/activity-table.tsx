"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, inputCls } from "@/components/fields";
import { fmtDate } from "@/lib/dates";
import { type ActivityRow, baht, STATES, type State } from "./shared";

const th = "border-b border-slate-200 px-4 py-2.5 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase";
const td = "border-b border-slate-100 px-4 py-3 align-top";

export function ActivityTable({ rows, today, payIfNow }: { rows: ActivityRow[]; today: string; payIfNow: string }) {
  const [type, setType] = useState("");
  const [state, setState] = useState("");
  const [find, setFind] = useState("");
  const types = [...new Map(rows.map((r) => [r.type_id, r.type]))];
  const shown = rows.filter((r) => (!type || r.type_id === type) && (!state || r.state === state) && r.name.toLowerCase().includes(find.trim().toLowerCase()));

  const payout = (r: ActivityRow) => {
    if (!r.sees) return "";
    if (r.state === "closed") return r.team_paid || r.supervisor_paid
      ? <>{r.team_paid && fmtDate(r.team_paid)}{r.supervisor_paid && r.supervisor_paid !== r.team_paid && <span className="block text-[13px] text-slate-500">Supervisor {fmtDate(r.supervisor_paid)}</span>}</>
      : Number(r.profit) <= 0 ? "Loss: no payout" : "No payout";
    if (r.state === "ready") return Number(r.profit) <= 0 ? "Loss: no payout" : payIfNow;
    if (r.bills_waiting) return `Tax of ${r.bills_waiting} ${r.bills_waiting === 1 ? "bill" : "bills"} not in yet`;
    return "-";
  };

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Type"><select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}><option value="">All types</option>{types.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field label="Status"><select value={state} onChange={(e) => setState(e.target.value)} className={inputCls}><option value="">All</option>{Object.entries(STATES).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field label="Find" className="flex-[0_1_260px]"><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Activity or student" className={inputCls} /></Field>
      </div>
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="relative overflow-x-auto">
          <table className="w-full border-collapse text-sm sm:min-w-[820px]">
            <thead><tr>
              <th className={th}>Activity</th><th className={`${th} hidden text-right sm:table-cell`}>Money in</th><th className={`${th} hidden text-right sm:table-cell`}>Costs</th>
              <th className={`${th} text-right`}>Net profit</th><th className={`${th} hidden sm:table-cell`}>Status</th><th className={`${th} hidden sm:table-cell`}>Payout</th>
            </tr></thead>
            <tbody>
              {shown.map((r) => {
                const [label, look] = STATES[r.state as State];
                const chip = <span className={`rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${look}`}>{label}</span>;
                return (
                  <tr key={r.id}>
                    <td className={`${td} break-words`}>
                      <Link href={`/activities/${r.id}`} className="font-medium text-navy hover:underline">{r.name}</Link>
                      <span className="block text-[13px] text-slate-500">{r.type} · {r.to_date < today ? "ended" : "ends"} {fmtDate(r.to_date)}</span>
                      {r.people.length > 0 && <span className="block text-[13px] text-slate-500">{r.people.join(", ")}</span>}
                      <span className="mt-1.5 block sm:hidden">{chip} <span className="text-[13px] text-slate-500">{payout(r)}</span></span>
                    </td>
                    {r.sees ? <>
                      <td className={`${td} hidden text-right whitespace-nowrap sm:table-cell`}>{Number(r.income_gross) ? baht(Number(r.income_net)) : "-"}</td>
                      <td className={`${td} hidden text-right whitespace-nowrap sm:table-cell`}>{r.cost_lines ? baht(Number(r.cost_counted)) : "-"}</td>
                      <td className={`${td} text-right font-semibold whitespace-nowrap`}>{baht(Number(r.profit))}</td>
                    </> : <><td className={`${td} hidden sm:table-cell`} /><td className={`${td} hidden sm:table-cell`} /><td className={`${td} text-right text-[13px] text-slate-500`}>Only its team</td></>}
                    <td className={`${td} hidden sm:table-cell`}>{chip}</td>
                    <td className={`${td} hidden sm:table-cell`}>{payout(r)}</td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={6} className={`${td} text-slate-500`}>{rows.length ? "Nothing matches." : "No activities yet."}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-3.5 text-[13px] text-slate-500">Net profit of an open activity is only the figure so far. A loss is never taken from another activity.</p>
      </section>
    </>
  );
}
