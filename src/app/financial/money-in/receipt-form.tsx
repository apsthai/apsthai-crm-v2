"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { DatePick } from "@/components/date-pick";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { addMonths, fmtDate, fmtMonth, monthStart } from "@/lib/dates";
import { n2, round2 } from "@/lib/fin";
import { type PartIn, saveReceipt } from "./actions";
import { type Kind, KINDS, OTHER, WAITING } from "./kinds";

export type InvoiceOption = {
  id: string; no: string; payer: string; currency: string; whtPct: number; lines: { id: string; student: string; left: number }[];
};
export type CaseOption = { id: string; label: string; payer: string; fee: number | null };
export type ActivityOption = { id: string; label: string; left: number | null };
export type EditPart = { kind: Kind; amount: number; activityId: string | null; invoiceId: string | null; caseId: string | null; what: string | null; lines: { id: string; amount: number }[] };
export type EditReceipt = { id: string; no: string; date: string; payer: string; amount: number; wht: number; locked: boolean; closed: string | null; parts: EditPart[] };
type Sched = { period_start: string; pay_date: string; done: boolean };

// One purpose: the whole receipt, or one part of a split one. inv: the invoice an activity's money pays, if one was sent.
type Part = { key: number; kind: Kind | ""; pick: string; inv: string; text: string; amt: string; some: boolean; paid: Record<string, string> };

const toNum = (t: string) => { const n = Number(t.replace(/,/g, "").trim() || 0); return Number.isFinite(n) ? n : NaN; };
const cents = (t: string) => Math.round(toNum(t) * 100);
const ghost = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-navy hover:border-navy";
const NO_CASE = "none", ELSE = "else", TYPED = "typed";
const numberFor = (iso: string, last: Record<string, number>) => {
  const m = iso.slice(0, 7).replace("-", "");
  return `T1${m}${String((last[m] ?? 0) + 1).padStart(3, "0")}`;
};

export function ReceiptForm({ invoices, cases, activities, usual, last, schedules, today, start, startCase, startActivity, edit, cancelHref }: {
  invoices: InvoiceOption[]; cases: CaseOption[]; activities: ActivityOption[]; usual: Partial<Record<Kind, number>>; last: Record<string, number>; schedules: Sched[];
  today: string; start?: string; startCase?: string; startActivity?: string; edit?: EditReceipt; cancelHref: string;
}) {
  const [error, action, busy] = useActionState(saveReceipt, null);
  const [note, setNote] = useState("");
  const [nextKey, setNextKey] = useState(100);

  const leftOf = (id: string) => round2(invoices.find((i) => i.id === id)?.lines.reduce((a, l) => a + l.left, 0) ?? 0);
  // What we already know about a purpose: who pays and how much.
  const guess = (kind: Kind | "", pick: string) => {
    if (kind === "commission") {
      const i = invoices.find((x) => x.id === pick);
      if (!i) return { payer: "", amt: "", wht: "" };
      const all = leftOf(i.id);
      return { payer: i.payer, amt: i.currency === "THB" ? n2(all) : "", wht: i.currency === "THB" && i.whtPct ? n2(round2((all / 1.07) * (i.whtPct / 100))) : "" };
    }
    if (kind === "visa") {
      const c = cases.find((x) => x.id === pick);
      const fee = c?.fee ?? usual.visa;
      return { payer: c?.payer ?? "", amt: fee ? n2(fee) : "", wht: "" };
    }
    if (kind === "activity") {
      const left = activities.find((x) => x.id === pick)?.left;
      return { payer: "", amt: left ? n2(left) : "", wht: "" };
    }
    return { payer: "", amt: kind === "career_test" && usual.career_test ? n2(usual.career_test) : "", wht: "" };
  };
  const firstPick = (kind: Kind) => (kind === "commission" ? invoices[0]?.id ?? "" : kind === "visa" ? cases[0]?.id ?? NO_CASE : kind === "other" ? OTHER[0] : "");
  const blank = (key: number, kind: Kind | "" = "", pick = ""): Part => ({ key, kind, pick, inv: "", text: "", amt: "", some: false, paid: {} });
  const fromEdit = (p: EditPart, key: number): Part => {
    const inv = p.invoiceId ? invoices.find((i) => i.id === p.invoiceId) : undefined;
    return {
      key, kind: p.kind, amt: n2(p.amount), inv: p.kind === "activity" ? p.invoiceId ?? "" : "",
      pick: p.kind === "commission" ? p.invoiceId ?? "" : p.kind === "visa" ? p.caseId ?? NO_CASE : p.kind === "activity" ? p.activityId ?? TYPED : p.kind === "other" ? (OTHER.includes(p.what ?? "") ? p.what! : ELSE) : "",
      text: p.kind === "activity" || (p.kind === "other" && !OTHER.includes(p.what ?? "")) ? p.what ?? "" : "",
      some: !!inv && inv.lines.some((l) => Math.abs((p.lines.find((x) => x.id === l.id)?.amount ?? 0) - l.left) > 0.004),
      paid: Object.fromEntries(p.lines.map((l) => [l.id, n2(l.amount)])),
    };
  };

  const known = start && invoices.some((i) => i.id === start) ? start : "";
  const knownCase = startCase && cases.some((c) => c.id === startCase) ? startCase : "";
  const knownActivity = startActivity && activities.some((x) => x.id === startActivity) ? startActivity : "";
  const first = knownActivity ? guess("activity", knownActivity) : known ? guess("commission", known) : knownCase ? guess("visa", knownCase) : null;
  const [parts, setParts] = useState<Part[]>(edit ? edit.parts.map((p, i) => fromEdit(p, i)) : [knownActivity ? blank(0, "activity", knownActivity) : known ? blank(0, "commission", known) : knownCase ? blank(0, "visa", knownCase) : blank(0)]);
  const [split, setSplit] = useState(!!edit && edit.parts.length > 1);
  const [date, setDate] = useState(edit?.date ?? today);
  const [typedNo, setTypedNo] = useState<string | null>(edit?.no ?? null); // null = the next number of that month
  const [payer, setPayer] = useState(edit?.payer ?? first?.payer ?? "");
  const [amt, setAmt] = useState(edit ? n2(edit.amount) : first?.amt ?? "");
  const [wht, setWht] = useState(edit ? (edit.wht ? n2(edit.wht) : "") : first?.wht ?? "");
  const no = typedNo ?? numberFor(date, last);
  const locked = !!edit?.locked || !!edit?.closed;

  const change = (key: number, o: Partial<Part>) => { setNote(""); setParts(parts.map((p) => (p.key === key ? { ...p, ...o } : p))); };
  // Choosing the purpose of the whole receipt fills in the payer and the amount.
  const choose = (kind: Kind, pick = firstPick(kind), inv = kind === "activity" ? parts[0].inv || known : "") => {
    change(parts[0].key, { kind, pick, inv, some: false, paid: {} });
    if (edit) return;
    const g = inv ? guess("commission", inv) : guess(kind, pick);
    setPayer(g.payer); setAmt(g.amt); setWht(g.wht);
  };
  const toggleSplit = () => {
    setNote("");
    if (split) { setParts([{ ...parts[0], amt: "" }]); setSplit(false); return; }
    setParts([{ ...parts[0], amt: "" }, blank(nextKey)]); setNextKey(nextKey + 1); setSplit(true);
  };
  const rest = cents(amt) - parts.reduce((a, p) => a + (cents(p.amt) || 0), 0);

  const invOf = (p: Part) => invoices.find((i) => i.id === (p.kind === "commission" ? p.pick : p.kind === "activity" ? p.inv : ""));
  // Part of the invoice: what each student paid. Otherwise everything left on it.
  const linesOf = (p: Part) => (invOf(p)?.lines ?? []).map((l) => ({ receivable_id: l.id, amount: p.some ? round2(toNum(p.paid[l.id] ?? "")) : l.left }));

  const check = () => {
    if (!/^T1\d{4}(0[1-9]|1[0-2])\d{3}$/.test(no.trim().toUpperCase())) return "The receipt number should look like T1202701008.";
    if (!split && !parts[0].kind) return "Choose what it is for.";
    if (parts.some((p) => !p.kind)) return "Choose what each part is for.";
    if (parts.some((p) => p.kind === "commission" && !p.pick)) return "Choose the invoice.";
    if (parts.some((p) => p.kind === "activity" && !p.pick)) return "Choose the activity.";
    if (parts.some((p) => p.kind === "other" && p.pick === ELSE && !p.text.trim())) return "Type what it is for.";
    if (!payer.trim()) return "Type the payer.";
    if (!(cents(amt) > 0)) return "Type the amount.";
    if (Number.isNaN(toNum(wht)) || toNum(wht) < 0) return "Type the tax withheld as a number.";
    if (split && (parts.length < 2 || parts.some((p) => !(cents(p.amt) > 0)))) return "Type an amount for every part, two parts or more.";
    if (split && rest !== 0) return "The parts must add up to the receipt.";
    if (parts.some((p) => linesOf(p).some((l) => Number.isNaN(l.amount)))) return "Type how much of each student was paid as a number.";
    return "";
  };
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = check();
    setNote(bad);
    if (bad) return;
    const list: PartIn[] = parts.map((p) => ({
      kind: p.kind, amount: round2(toNum(split ? p.amt : amt)),
      ...(p.kind === "commission" ? { invoice_id: p.pick, lines: linesOf(p) } : {}),
      ...(p.kind === "visa" ? { case_id: p.pick === NO_CASE ? null : p.pick } : {}),
      ...(p.kind === "activity" ? (p.pick === TYPED ? { what: p.text } : { activity_id: p.pick, ...(p.inv ? { invoice_id: p.inv, lines: linesOf(p) } : {}) }) : {}),
      ...(p.kind === "other" ? { what: p.pick === ELSE ? p.text.trim() : p.pick } : {}),
    }));
    startTransition(() => action({ id: edit?.id ?? null, no: no.trim(), date, payer: payer.trim(), amount: round2(toNum(amt)), wht: round2(toNum(wht)), parts: list }));
  };

  const pays = parts.some((p) => p.kind === "commission" || (p.kind === "visa" && p.pick !== NO_CASE));
  // The round of that month, or the next one still open.
  const sched = schedules.find((s) => s.period_start >= monthStart(date) && !s.done);
  const late = !!sched && sched.period_start !== monthStart(date);
  const msg = note || error;

  const picker = (p: Part, whole: boolean) => {
    const label = whole ? "" : ` of part ${parts.indexOf(p) + 1}`;
    const inv = invOf(p);
    const on = (pick: string, invoice = p.inv) => (whole ? choose(p.kind as Kind, pick, invoice) : change(p.key, { pick, inv: invoice, some: false, paid: {} }));
    const option = (i: InvoiceOption) => <option key={i.id} value={i.id}>{i.no} · {i.payer} · {i.currency} {n2(leftOf(i.id))} left</option>;
    const money = toNum(whole ? amt : p.amt);
    return (
      <>
        {p.kind === "commission" && (invoices.length ? (
          <Field label="Invoice" className="max-w-xl">
            <select aria-label={`Invoice${label}`} value={p.pick} onChange={(e) => on(e.target.value)} className={inputCls}>
              {!p.pick && <option value="">Choose an invoice</option>}
              {invoices.map(option)}
            </select>
          </Field>
        ) : <p className="text-[13px] text-slate-500">No invoice is waiting for money.</p>)}
        {p.kind === "activity" && (activities.length || p.pick === TYPED ? (
          <Field label="Activity" className="max-w-xl">
            <select aria-label={`Activity${label}`} value={p.pick} onChange={(e) => on(e.target.value)} className={inputCls}>
              {!p.pick && <option value="">Choose an activity</option>}
              {p.pick === TYPED && <option value={TYPED}>{p.text} (not linked yet)</option>}
              {activities.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </Field>
        ) : <p className="text-[13px] text-slate-500">No activity is open. <Link href="/activities/new" className="text-navy underline">Add the activity</Link> first.</p>)}
        {p.kind === "activity" && p.pick !== TYPED && invoices.length > 0 && (
          <Field label="Invoice (if one was sent)" className="max-w-xl">
            <select aria-label={`Invoice for the activity${label}`} value={p.inv} onChange={(e) => on(p.pick, e.target.value)} className={inputCls}>
              <option value="">No invoice</option>{invoices.map(option)}
            </select>
          </Field>
        )}
        {inv && (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={p.some} className="size-4 accent-navy" onChange={(e) => change(p.key, { some: e.target.checked, paid: Object.fromEntries(inv.lines.map((l) => [l.id, n2(l.left)])) })} />
              Only part of the invoice was paid
            </label>
            {p.some && (
              <div className="flex max-w-xl flex-col gap-2 rounded-lg bg-slate-50 p-3">
                {inv.lines.map((l) => (
                  <label key={l.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0">{l.student} <span className="text-xs text-slate-500">(left {n2(l.left)})</span></span>
                    <input value={p.paid[l.id] ?? ""} onChange={(e) => change(p.key, { paid: { ...p.paid, [l.id]: e.target.value } })} inputMode="decimal"
                      aria-label={`${inv.currency} paid for ${l.student}`} className={`${inputCls} !w-32 text-right`} />
                  </label>
                ))}
                <p className="text-xs text-slate-500">In {inv.currency}. Put 0 for a student not paid this time.</p>
              </div>
            )}
            {!p.some && inv.currency === "THB" && money > 0 && Math.abs(money - leftOf(inv.id)) > 0.004 && (
              <p className="text-[13px] text-amber-800">The invoice has ฿{n2(leftOf(inv.id))} left. If only part of it was paid, tick the box above, or it will be marked as fully paid.</p>
            )}
          </div>
        )}
        {p.kind === "visa" && (
          <Field label="Visa case" className="max-w-xl">
            <select aria-label={`Visa case${label}`} value={p.pick} onChange={(e) => on(e.target.value)} className={inputCls}>
              {cases.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              <option value={NO_CASE}>{WAITING}</option>
            </select>
          </Field>
        )}
        {p.kind === "other" && (
          <div className="flex flex-wrap gap-3">
            <Field label="Kind of income" className="min-w-60">
              <select aria-label={`Kind of income${label}`} value={p.pick} onChange={(e) => on(e.target.value)} className={inputCls}>
                {OTHER.map((o) => <option key={o}>{o}</option>)}<option value={ELSE}>Something else</option>
              </select>
            </Field>
            {p.pick === ELSE && <Field label="What is it for?" className="flex-[1_1_240px]"><input aria-label={`What it is for${label}`} value={p.text} maxLength={120} onChange={(e) => change(p.key, { text: e.target.value })} className={inputCls} /></Field>}
          </div>
        )}
      </>
    );
  };

  return (
    <form onSubmit={send} className="flex flex-col gap-4">
      {locked ? (
        <p className="rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-600">
          {edit?.locked ? "The commission from this receipt is already checked or paid, so only the number and the payer can change here. Correct an amount in the next round."
            : `${edit?.closed} is closed, so only the number and the payer can change here. Reopen the activity to change the money.`}
        </p>
      ) : !split ? (
        <>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-slate-600">What is it for?</legend>
            <div className="flex flex-wrap gap-2">
              {KINDS.map((k) => (
                <button key={k.id} type="button" aria-pressed={parts[0].kind === k.id} onClick={() => choose(k.id)}
                  className={`min-h-10 rounded-lg border-2 px-3.5 text-sm text-slate-900 ${parts[0].kind === k.id ? "border-navy bg-navy-50" : "border-slate-300 bg-white hover:border-navy"}`}>{k.name}</button>
              ))}
            </div>
          </fieldset>
          {picker(parts[0], true)}
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <span className="text-[13px] font-medium text-slate-600">What is each part for?</span>
          {parts.map((p, i) => (
            <div key={p.key} className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <select aria-label={`Part ${i + 1}`} value={p.kind} onChange={(e) => change(p.key, { kind: e.target.value as Kind, pick: firstPick(e.target.value as Kind), inv: "", some: false, paid: {} })} className={`${inputCls} min-w-0 flex-[1_1_180px]`}>
                  <option value="" disabled>Choose</option>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
                <input aria-label={`Amount of part ${i + 1}`} value={p.amt} onChange={(e) => change(p.key, { amt: e.target.value })} inputMode="decimal" placeholder="THB incl. VAT" className={`${inputCls} !w-36 text-right`} />
                {parts.length > 2 && <button type="button" aria-label={`Remove part ${i + 1}`} onClick={() => { setNote(""); setParts(parts.filter((x) => x.key !== p.key)); }} className={ghost}>Remove</button>}
              </div>
              {picker(p, false)}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => { setParts([...parts, blank(nextKey)]); setNextKey(nextKey + 1); }} className={ghost}>+ Add part</button>
            {cents(amt) > 0 && <span className={`text-[13px] ${rest === 0 ? "text-emerald-700" : "text-amber-800"}`}>{rest === 0 ? "Matches the receipt" : rest > 0 ? `฿${n2(rest / 100)} left to split` : `฿${n2(-rest / 100)} too much`}</span>}
          </div>
        </div>
      )}
      {!locked && <div><button type="button" onClick={toggleSplit} className={ghost}>{split ? "Use one purpose only" : "Split between several"}</button></div>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1.4fr_1fr_1fr]">
        <Field label="Receipt no."><input value={no} onChange={(e) => setTypedNo(e.target.value)} autoComplete="off" className={inputCls} /></Field>
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-slate-600">Date on the receipt</span>
          {locked ? <span className="py-2 text-sm font-semibold">{fmtDate(date)}</span> : <DatePick name="date" defaultValue={date} label="Date on the receipt" onChange={setDate} />}
        </div>
        <Field label="Payer"><input value={payer} onChange={(e) => setPayer(e.target.value)} maxLength={200} placeholder="Name on the receipt" className={inputCls} /></Field>
        <Field label="Amount (THB incl. VAT)"><input value={amt} onChange={(e) => setAmt(e.target.value)} disabled={locked} inputMode="decimal" placeholder="0.00" className={`${inputCls} text-right disabled:bg-slate-50`} /></Field>
        <Field label="Tax withheld (if any)"><input value={wht} onChange={(e) => setWht(e.target.value)} disabled={locked} inputMode="decimal" placeholder="0.00" className={`${inputCls} text-right disabled:bg-slate-50`} /></Field>
      </div>
      {pays && !locked && (
        <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-[13px]">
          <b>Money in {fmtMonth(date)}</b>{late ? <>. That round is already checked, so this goes into the round of {fmtMonth(sched.period_start)}. </> : <>, checked in {fmtMonth(addMonths(date, 1))}. </>}{sched ? <>Team paid <b>{fmtDate(sched.pay_date)}</b>.</> : <span className="text-brand-red">No pay date is set up for this month yet.</span>}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {msg ? <span role="alert" className="text-[13px] text-brand-red">{msg}</span>
          : <span className="text-[13px] text-slate-500">{edit ? "The same receipt number cannot be saved twice." : "The next number is filled in. The same receipt number cannot be saved twice."}</span>}
        <span className="flex gap-2">
          {edit && <Link href={cancelHref} scroll={false} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-600">Cancel</Link>}
          <Submit busy={busy}>{edit ? "Save changes" : "Save money in"}</Submit>
        </span>
      </div>
    </form>
  );
}
