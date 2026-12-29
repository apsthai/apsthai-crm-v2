"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { DatePick } from "@/components/date-pick";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { n2 } from "@/lib/fin";
import { saveBill } from "./actions";

export type Bill = {
  id: string; supplier: string; no: string; paidOn: string; currency: string; total: number; thb: number; noTax: boolean; pp36: number | null; pnd54: number | null;
  lines: { label: string; activity: string; amount: number }[];
};
type Line = { key: number; label: string; activity: string; amount: string };

const CURRENCIES = ["GBP", "USD", "EUR", "SGD", "AUD", "NZD", "CAD", "CHF", "JPY", "CNY", "HKD"];
const toNum = (t: string) => { const n = Number(t.replace(/,/g, "").trim() || 0); return Number.isFinite(n) ? n : NaN; };
const cents = (t: string) => Math.round(toNum(t) * 100) || 0;
const f = (c: number) => n2(c / 100);
const ghost = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-navy hover:border-navy";
const card = "flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5";
const h2 = "text-base font-semibold text-slate-900";
const NEW = "new supplier";

export function BillForm({ bill: b, activities, suppliers, today }: { bill?: Bill; activities: { id: string; name: string }[]; suppliers: { name: string; currency: string }[]; today: string }) {
  const [error, action, busy] = useActionState(saveBill, null);
  const [msg, setMsg] = useState("");
  const [pick, setPick] = useState(b?.supplier ?? suppliers[0]?.name ?? NEW);
  const [typed, setTyped] = useState("");
  const [no, setNo] = useState(b?.no ?? "");
  const [paidOn, setPaidOn] = useState(b?.paidOn ?? today);
  const [currency, setCurrency] = useState(b?.currency ?? suppliers[0]?.currency ?? "GBP");
  const [total, setTotal] = useState(b ? n2(b.total) : "");
  const [thb, setThb] = useState(b ? n2(b.thb) : "");
  const [noTax, setNoTax] = useState(b?.noTax ?? false);
  const [pp, setPp] = useState(b?.pp36 != null ? n2(b.pp36) : "");
  const [pnd, setPnd] = useState(b?.pnd54 != null ? n2(b.pnd54) : "");
  const first = activities.length === 1 ? activities[0].id : "";
  const [lines, setLines] = useState<Line[]>(b ? b.lines.map((l, i) => ({ key: i, label: l.label, activity: l.activity, amount: n2(l.amount) })) : [{ key: 0, label: "", activity: first, amount: "" }]);
  const [nextKey, setNextKey] = useState(1000);
  const [asking, setAsking] = useState<number | null>(null);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { setMsg(""); set(v); };

  // The THB and the tax are shared by the size of each line; the last line takes the rounding (as in the database).
  const bill = cents(total), size = lines.map((l) => cents(l.amount)), sum = size.reduce((x, v) => x + v, 0), match = bill > 0 && sum === bill;
  const tax = noTax ? 0 : cents(pp) + cents(pnd);
  const share = (all: number) => {
    const raw = size.map((x) => (bill ? Math.round((all * x) / bill) : 0));
    return match ? raw.map((v, i) => (i === raw.length - 1 ? all - raw.slice(0, -1).reduce((x, y) => x + y, 0) : v)) : raw;
  };
  const T = share(cents(thb)), X = share(tax);
  const setLine = (key: number, o: Partial<Line>) => edit(setLines)(lines.map((l) => (l.key === key ? { ...l, ...o } : l)));
  const drop = (key: number) => { setAsking(null); edit(setLines)(lines.filter((l) => l.key !== key)); };

  const check = () => {
    if (pick === NEW && !typed.trim()) return "Type the supplier.";
    if (!no.trim()) return "Type the bill number.";
    if (!(bill > 0) || !(cents(thb) > 0)) return "Type the bill total and the THB that left the bank.";
    if (!noTax && [pp, pnd].some((t) => t.trim() && !(toNum(t) >= 0))) return "Type the tax as a number.";
    if (!lines.length || lines.some((l) => !l.label.trim() || !(cents(l.amount) > 0))) return "Every line needs a name and an amount.";
    if (lines.some((l) => !l.activity)) return "Choose the activity of every line.";
    if (!match) return "The lines must add up to the bill.";
    return "";
  };
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = check();
    setMsg(bad);
    if (bad) return;
    const taxOf = (t: string) => (noTax || !t.trim() ? null : cents(t) / 100);
    startTransition(() => action({
      id: b?.id ?? null, supplier: pick === NEW ? typed.trim() : pick, no: no.trim(), paidOn, currency, total: bill / 100, thb: cents(thb) / 100, noTax, pp36: taxOf(pp), pnd54: taxOf(pnd),
      lines: lines.map((l) => ({ label: l.label.trim(), activity_id: l.activity, amount: cents(l.amount) / 100 })),
    }));
  };
  const cols = "sm:grid sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_7rem_6.5rem_5.5rem_6.5rem_4.5rem] sm:items-center sm:gap-3";
  const money = (label: string, value: string, strong = false) => <span className={`text-sm sm:text-right ${strong ? "font-semibold" : ""}`}><span className="font-normal text-slate-500 sm:hidden">{label} </span>{value}</span>;

  return (
    <form id="form" onSubmit={send} className="flex flex-col gap-4">
      <section className={card}>
        <h2 className={h2}>{b ? `1. Edit the bill: ${b.no}` : "1. The bill"}</h2>
        <div className="flex flex-wrap gap-3">
          <Field label="Supplier" className="flex-[1_1_170px]">
            <select value={pick} onChange={(e) => { const s = suppliers.find((x) => x.name === e.target.value); edit(setPick)(e.target.value); if (s) setCurrency(s.currency); }} className={inputCls}>{suppliers.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}<option value={NEW}>New supplier</option></select>
          </Field>
          {pick === NEW && <Field label="Name of the supplier" className="flex-[1_1_170px]"><input value={typed} onChange={(e) => edit(setTyped)(e.target.value)} maxLength={120} className={inputCls} /></Field>}
          <Field label="Bill no." className="flex-[1_1_140px]"><input value={no} onChange={(e) => edit(setNo)(e.target.value)} maxLength={80} className={inputCls} /></Field>
          <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">Paid on</span><DatePick name="paid_on" defaultValue={paidOn} label="Paid on" onChange={edit(setPaidOn)} /></div>
          <Field label="Currency" className="w-28"><select value={currency} onChange={(e) => edit(setCurrency)(e.target.value)} className={inputCls}>{[...new Set([...CURRENCIES, currency])].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label={`Bill total (${currency})`} className="flex-[1_1_120px]"><input value={total} onChange={(e) => edit(setTotal)(e.target.value)} inputMode="decimal" placeholder="0.00" className={`${inputCls} text-right`} /></Field>
          <Field label="THB that left the bank" className="max-w-60 flex-[1_1_150px]"><input value={thb} onChange={(e) => edit(setThb)(e.target.value)} inputMode="decimal" placeholder="0.00" className={`${inputCls} text-right`} /></Field>
        </div>
      </section>

      <section className={card}>
        <h2 className={h2}>2. Tax paid by APSthai for this bill</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="PP36 (ภ.พ.36)" className="w-40"><input value={noTax ? "" : pp} onChange={(e) => edit(setPp)(e.target.value)} disabled={noTax} inputMode="decimal" placeholder={noTax ? "No tax" : "Not in yet"} className={`${inputCls} text-right disabled:bg-slate-50`} /></Field>
          <Field label="PND54 (ภ.ง.ด.54)" className="w-40"><input value={noTax ? "" : pnd} onChange={(e) => edit(setPnd)(e.target.value)} disabled={noTax} inputMode="decimal" placeholder={noTax ? "No tax" : "Not in yet"} className={`${inputCls} text-right disabled:bg-slate-50`} /></Field>
          <span className="py-2 text-sm">Total tax <b>฿{f(tax)}</b></span>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={noTax} onChange={(e) => edit(setNoTax)(e.target.checked)} className="size-4 accent-navy" />No tax on this bill</label>
        <p className="text-[13px] text-slate-500">Type the amounts really paid, and 0 if one of them does not apply. Until both are in, every activity on this bill says &quot;Waiting for costs&quot;.</p>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={h2}>3. Which activity is each line for?</h2>
          <button type="button" onClick={() => { edit(setLines)([...lines, { key: nextKey, label: "", activity: first, amount: "" }]); setNextKey(nextKey + 1); }} className={ghost}>+ Add line</button>
        </div>
        <div>
          <div className={`hidden border-b border-slate-200 pb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase ${cols}`}><span>Line on the bill</span><span>Activity</span><span className="text-right">{currency}</span><span className="text-right">THB</span><span className="text-right">Tax share</span><span className="text-right">Total cost</span><span /></div>
          {lines.map((l, i) => (
            <div key={l.key} className={`flex flex-col gap-2 border-b border-slate-100 py-3 sm:py-2 ${cols}`}>
              <input aria-label={`Line ${i + 1}: name`} value={l.label} onChange={(e) => setLine(l.key, { label: e.target.value })} maxLength={200} placeholder="As on the bill" className={inputCls} />
              <select aria-label={`Line ${i + 1}: activity`} value={l.activity} onChange={(e) => setLine(l.key, { activity: e.target.value })} className={inputCls}>
                {!l.activity && <option value="">Choose</option>}{activities.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <input aria-label={`Line ${i + 1}: amount`} value={l.amount} onChange={(e) => setLine(l.key, { amount: e.target.value })} inputMode="decimal" placeholder={currency} className={`${inputCls} text-right`} />
              {money("THB", f(T[i]))}{money("Tax share", f(X[i]))}{money("Total cost", f(T[i] + X[i]), true)}
              <span className="sm:text-right">{lines.length > 1 && asking !== l.key && <button type="button" aria-label={`Delete line ${i + 1}`} onClick={() => (l.label.trim() || l.amount ? setAsking(l.key) : drop(l.key))} className={ghost}>Delete</button>}</span>
              {asking === l.key && (
                <span className="flex flex-wrap items-center gap-2 text-[13px] text-slate-600 sm:col-span-full">Delete this?
                  <button type="button" onClick={() => drop(l.key)} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-brand-red">Yes, delete</button>
                  <button type="button" onClick={() => setAsking(null)} className={ghost}>Keep</button></span>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-sm">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${match ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
              {match ? "Matches the bill" : !bill ? "Type the bill total" : sum < bill ? `${currency} ${f(bill - sum)} left` : `${currency} ${f(sum - bill)} too much`}</span>
            <span>{currency} <b>{f(sum)}</b> · THB {f(T.reduce((x, v) => x + v, 0))} + tax {f(X.reduce((x, v) => x + v, 0))} = <b>฿{f(T.reduce((x, v) => x + v, 0) + X.reduce((x, v) => x + v, 0))}</b></span>
          </div>
        </div>
        <p className="text-[13px] text-slate-500">The lines must add up to the bill before it can be saved. THB and tax are shared by the amount of each line.</p>
      </section>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {(msg || error) && <span role="alert" className="mr-auto text-[13px] text-brand-red">{msg || error}</span>}
        {b && <Link href="/financial/bills" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-600">Cancel</Link>}
        <Submit busy={busy}>{b ? "Save changes" : "Save bill"}</Submit>
      </div>
    </form>
  );
}
