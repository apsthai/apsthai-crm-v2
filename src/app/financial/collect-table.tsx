"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { btn, btnMain, btnSmall, formEnd } from "@/components/buttons";
import { DatePick } from "@/components/date-pick";
import { Field, inputCls } from "@/components/fields";
import type { CaseOption } from "@/components/case-pick";
import { FindPick } from "@/components/find-pick";
import { DeleteButton } from "@/components/delete-button";
import { Submit } from "@/components/submit";
import { fmtDate } from "@/lib/dates";
import { money, n2 } from "@/lib/fin";
import type { Rv } from "@/lib/fin-data";
import { addReceivable, deleteReceivable, dropReceivable, saveReceivable } from "./actions";

type Row = Rv & { approved: string };

export function CollectTable({ rows, addByHand, today, inAWeek }:
  { rows: Row[]; addByHand: React.ReactNode; today: string; inAWeek: string }) {
  const [school, setSchool] = useState("");
  const [cur, setCur] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const schools = useMemo(() => [...new Set(rows.map((r) => r.school || "No school"))].sort(), [rows]);
  const currencies = useMemo(() => [...new Set(rows.map((r) => r.currency))].sort(), [rows]);
  const due = (r: Row) => !!r.followUpOn && r.followUpOn <= today;
  // Follow-ups that are due come first, then the rest in the order they were added.
  const shown = rows.filter((r) => (!school || (r.school || "No school") === school) && (!cur || r.currency === cur))
    .sort((a, b) => Number(due(b)) - Number(due(a)) || (due(a) && due(b) ? a.followUpOn!.localeCompare(b.followUpOn!) : 0));
  const chosen = rows.filter((r) => picked.includes(r.id));
  const pickedCur = chosen[0]?.currency;
  const total = chosen.reduce((s, r) => s + r.amount, 0);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  // The parts of a row that the table and the phone cards share.
  const view = (r: Row) => {
    const on = picked.includes(r.id), open = editing === r.id;
    const blocked = !on && !!pickedCur && r.currency !== pickedCur;
    return {
      open, look: open ? "bg-slate-50" : on ? "bg-navy-50" : due(r) ? "bg-red-50" : "bg-white",
      tick: <input type="checkbox" aria-label={`Pick ${r.student}`} checked={on} disabled={blocked} onChange={() => toggle(r.id)}
        title={blocked ? `One invoice has one currency (${pickedCur})` : undefined} className="size-4 accent-navy" />,
      amount: r.amount ? money(r.amount, r.currency) : <span className="text-amber-800">{r.currency} · amount to confirm</span>,
      follow: (r.followUpOn || r.followUpNote) && (
        <span className="block max-w-[260px] md:max-w-[200px]">
          {r.followUpOn && <span className={`text-xs font-semibold ${due(r) ? "text-brand-red" : "text-slate-600"}`}>{due(r) ? "Due " : ""}{fmtDate(r.followUpOn)}</span>}
          {r.followUpNote && <span className="block truncate text-xs text-slate-500" title={r.followUpNote}>{r.followUpNote}</span>}
        </span>
      ),
      button: <button type="button" data-edit onClick={() => setEditing(open ? null : r.id)} aria-expanded={open} aria-label={`${open ? "Close" : "Edit"} ${r.student}`} className={btnSmall}>{open ? "Close" : "Edit"}</button>,
    };
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <h2 className="text-base font-semibold text-slate-900">To collect</h2>
          <p className="mt-0.5 text-[13px] text-slate-500">
            Amounts made when Admin approved a case. Tick the students to put on one invoice. You choose who to bill on the next step.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="School" value={school} onChange={(e) => setSchool(e.target.value)} className={`${inputCls} !w-auto max-w-full`}>
            <option value="">All schools</option>
            {schools.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select aria-label="Currency" value={cur} onChange={(e) => setCur(e.target.value)} className={`${inputCls} !w-auto max-w-full`}>
            <option value="">All currencies</option>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      {/* On a phone: one card for each amount. */}
      <div className="border-t border-slate-200 md:hidden">
        {shown.length === 0 && <p className="px-5 py-3 text-sm text-slate-500">Nothing to collect right now.</p>}
        {shown.map((r) => {
          const v = view(r);
          return (
            <div key={r.id} className={`flex flex-col gap-2 border-b border-slate-100 px-4 py-3 text-sm ${v.look}`}>
              <div className="flex items-start gap-3">
                <span className="pt-0.5">{v.tick}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap justify-between gap-x-3"><Link href={`/cases/${r.caseId}`} className="font-medium text-navy hover:underline">{r.student}</Link><span className="font-medium">{v.amount}</span></span>
                  <span className="block text-[13px] break-words text-slate-600">{[r.school, r.programme, r.service].filter(Boolean).join(" · ")}</span>
                  <span className="block text-[13px] break-words text-slate-500">{[r.how, r.staff.join(", "), `added ${r.approved}`].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1.5 flex items-end justify-between gap-3"><span className="min-w-0">{v.follow}</span>{v.button}</span>
                </span>
              </div>
              {v.open && <EditPanel row={r} inAWeek={inAWeek} onClose={() => setEditing(null)} />}
            </div>
          );
        })}
      </div>
      <div className="relative hidden overflow-x-auto md:block">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs tracking-wide text-slate-500 uppercase">
              <th className="border-b border-slate-200 px-4 py-2.5 font-semibold"><span className="sr-only">Pick</span></th>
              <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">Student</th>
              <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">School · programme</th>
              <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">Service</th>
              <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">How it is worked out</th>
              <th className="border-b border-slate-200 px-4 py-2.5 text-right font-semibold">Amount</th>
              <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">Staff</th>
              <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">Follow up</th>
              <th className="border-b border-slate-200 px-4 py-2.5"><span className="sr-only">Edit</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={9} className="px-4 py-3 text-slate-500">Nothing to collect right now.</td></tr>}
            {shown.map((r) => {
              const v = view(r);
              return [
                <tr key={r.id} className={v.look}>
                  <td className="border-b border-slate-100 px-4 py-2.5">{v.tick}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5">
                    <Link href={`/cases/${r.caseId}`} className="font-medium text-navy hover:underline">{r.student}</Link>
                    <div className="text-xs text-slate-500">Added {r.approved}</div>
                  </td>
                  <td className="border-b border-slate-100 px-4 py-2.5">{[r.school, r.programme].filter(Boolean).join(" · ") || "-"}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5 text-slate-600">{r.service}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5 text-slate-600">{r.how}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5 text-right font-medium whitespace-nowrap">{v.amount}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5 text-slate-600">{r.staff.join(", ")}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5">{v.follow || <span className="text-xs text-slate-500">-</span>}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5 text-right">{v.button}</td>
                </tr>,
                v.open && (
                  <tr key={`${r.id}-edit`} className="bg-slate-50">
                    <td colSpan={9} className="border-b border-slate-200 px-4 pt-1 pb-4"><EditPanel row={r} inAWeek={inAWeek} onClose={() => setEditing(null)} /></td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <span className="text-sm text-slate-600">
          {chosen.length ? <><b>{chosen.length} {chosen.length === 1 ? "student" : "students"}</b> picked · {pickedCur} {n2(total)}</> : "Tick students to bill"}
        </span>
        <div className="flex flex-wrap gap-2" data-edit>
          {addByHand}
          {chosen.length > 0 ? (
            <Link href={`/financial/invoices/new?r=${picked.join(",")}`}
              className={btnMain}>
              Create invoice for {chosen.length} {chosen.length === 1 ? "student" : "students"}
            </Link>
          ) : (
            <span className={`${btnMain} pointer-events-none opacity-50`} aria-disabled="true">Create invoice</span>
          )}
        </div>
      </div>
    </section>
  );
}

const CURRENCIES = ["GBP", "THB", "SGD", "USD", "AUD", "EUR", "NZD", "CAD", "CHF"];

// Everything about one amount in one place: what it is, how much, and when to chase it.
function EditPanel({ row, inAWeek, onClose }: { row: Row; inAWeek: string; onClose: () => void }) {
  const [remind, setRemind] = useState(!!row.followUpOn);
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-4 rounded-lg border border-slate-200 bg-white p-4">
      <form action={saveReceivable} className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
        <input type="hidden" name="id" value={row.id} />
        <div className="grid gap-3 sm:grid-cols-[1.4fr_0.8fr_1fr]">
          <Field label="What it is">
            <select name="type" defaultValue={row.type} className={inputCls}>
              <option value="commission">Commission from a school</option>
              <option value="service_fee">Service fee</option>
            </select>
          </Field>
          <Field label="Currency">
            <select name="currency" defaultValue={row.currency} className={inputCls}>
              {[...new Set([row.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Amount (optional, blank = to confirm)">
            <input name="amount" defaultValue={row.amount ? n2(row.amount) : ""} inputMode="decimal" className={`${inputCls} text-right`} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} className="size-4 accent-navy" />
              Remind me on
            </label>
            {remind ? <DatePick name="follow_up_on" defaultValue={row.followUpOn ?? inAWeek} label="Follow up on" />
              : <span className="py-2 text-sm text-slate-500">No reminder</span>}
          </div>
          <Field label="Note (optional)">
            <input name="follow_up_note" defaultValue={row.followUpNote ?? ""} className={inputCls}
              placeholder="e.g. Asked the school for the amount on 14 Oct" />
          </Field>
        </div>
        <div className={formEnd}>
          <button type="button" onClick={onClose} className={btn}>Cancel</button>
          <Submit>Save changes</Submit>
        </div>
      </form>
      <div className="flex flex-[1_1_200px] flex-col gap-2 border-slate-200 text-sm sm:border-l sm:pl-6">
        <span className="font-medium text-slate-700">{row.canDelete ? "Added by mistake?" : "Not going to bill this?"}</span>
        <DeleteButton action={row.canDelete ? deleteReceivable : dropReceivable} fields={{ id: row.id }}
          label={row.canDelete ? "Delete this amount" : "Not collecting"} confirm={row.canDelete ? "Yes, delete" : "Yes, take off"}
          question={row.canDelete ? `Delete ${row.student}'s amount? This cannot be undone.` : `Take ${row.student} off the list?`} />
      </div>
    </div>
  );
}

export function AddByHand({ cases, fixedCase, inAWeek, backTo, label = "+ Add an amount by hand", up = false }:
  { cases?: CaseOption[]; fixedCase?: string; inAWeek: string; backTo?: string; label?: string; up?: boolean }) {
  const [caseId, setCase] = useState("");
  return (
    <details className="relative" data-edit>
      <summary className={btn}>
        {label}
      </summary>
      {/* On a phone it opens in the page: a floating box would run off the side. */}
      <form action={addReceivable}
        className={`mt-2 flex w-[min(360px,calc(100vw-76px))] flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-lg sm:absolute sm:right-0 sm:z-10 ${up ? "sm:bottom-full sm:mb-2" : "sm:top-full"}`}>
        {backTo && <input type="hidden" name="back_to" value={backTo} />}
        {fixedCase ? <input type="hidden" name="case_id" value={fixedCase} /> : <FindPick options={cases ?? []} value={caseId} onChange={setCase} name="case_id" label="Case" none="No case with this name." />}
        <Field label="What it is">
          <select name="type" className={inputCls} defaultValue="commission">
            <option value="commission">Commission from a school</option>
            <option value="service_fee">Service fee</option>
          </select>
        </Field>
        <div className="grid grid-cols-[110px_1fr] gap-2">
          <Field label="Currency">
            <select name="currency" className={inputCls} defaultValue="GBP">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="Amount (optional)">
            <input name="amount" inputMode="decimal" className={`${inputCls} text-right`} placeholder="0.00" />
          </Field>
        </div>
        <Field label="Follow up on"><DatePick name="follow_up_on" defaultValue={inAWeek} label="Follow up on" /></Field>
        <Field label="Note (optional)">
          <textarea name="follow_up_note" rows={2} className={inputCls} placeholder="e.g. Waiting for the school to confirm the amount" />
        </Field>
        <div className={formEnd}><Submit>Add to the list</Submit></div>
      </form>
    </details>
  );
}
