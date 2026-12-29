"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { DatePick } from "@/components/date-pick";
import { DeleteButton } from "@/components/delete-button";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { fmtDate, fmtMonth, monthStart } from "@/lib/dates";
import { n2 } from "@/lib/fin";
import { closeActivity, deleteActivity, reopenActivity, saveActivity } from "./actions";
import { baht, type Person, type TypeOption } from "./shared";

export type Cost = { id: string | null; label: string; paid: number; vat: boolean };
export type Activity = {
  id: string; name: string; type: string; price: number | null; from: string; to: string; allCosts: boolean; teamPct: number; people: string[];
  supervisor: string | null; supervisorPct: number; costs: Cost[];
  closed: { month: string; team: number; supervisor: number; teamPaid: string | null; supervisorPaid: string | null; locked: boolean } | null;
  income: { id: string; receipt_no: string | null; date: string; gross: number; net: number }[];
  bills: { id: string; bill_id: string; supplier: string; bill_no: string; label: string; thb: number; tax: number; tax_known: boolean }[];
};
export type Sched = { cycle: string; period_start: string; period_end: string; pay_date: string };

type CostRow = { key: number; id: string | null; label: string; paid: string; vat: boolean };
const toNum = (t: string) => { const n = Number(t.replace(/,/g, "").trim() || 0); return Number.isFinite(n) ? n : NaN; };
const cents = (t: string | number) => Math.round((typeof t === "number" ? t : toNum(t)) * 100) || 0;
const counts = (paid: number, vat: boolean) => (vat ? Math.round(paid / 1.07) : paid);
const b = (c: number) => baht(c / 100);
const ghost = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-navy hover:border-navy disabled:opacity-50";
const card = "min-w-0 rounded-xl border border-slate-200 bg-white p-5";
const h2 = "text-base font-semibold text-slate-900";
const note = "text-[13px] text-slate-500";
const th = "border-b border-slate-200 px-2 py-2 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase first:pl-0 last:pr-0";
const td = "border-b border-slate-100 px-2 py-2 first:pl-0 last:pr-0";
const off = "disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-700";

// One activity: details, money in, costs, who shares the profit, and closing it. Nothing is saved until Save.
export function ActivityForm({ activity: a, head, types, staff, today, canEdit, office = false, schedules = [], months = [] }: {
  activity?: Activity; head?: React.ReactNode; types: TypeOption[]; staff: Person[]; today: string; canEdit: boolean; office?: boolean; schedules?: Sched[]; months?: string[];
}) {
  const [error, action, busy] = useActionState(saveActivity, null);
  const [msg, setMsg] = useState("");
  const [name, setName] = useState(a?.name ?? "");
  const [type, setType] = useState(a?.type ?? types[0].id);
  const [price, setPrice] = useState(a?.price != null ? n2(a.price) : "");
  const [from, setFrom] = useState(a?.from ?? today);
  const [to, setTo] = useState(a?.to ?? today);
  const [allCosts, setAllCosts] = useState(a?.allCosts ?? false);
  const [teamPct, setTeamPct] = useState(String(a?.teamPct ?? types[0].teamPct));
  const [people, setPeople] = useState(a?.people ?? types[0].usual);
  const [sup, setSup] = useState(!!a?.supervisor);
  const typeNow = types.find((t) => t.id === type);
  const [supId, setSupId] = useState(a?.supervisor ?? types[0].supervisorId ?? staff[0]?.id ?? "");
  const [supPct, setSupPct] = useState(String(a?.supervisor ? a.supervisorPct : typeNow?.supervisorPct ?? 15));
  const [costs, setCosts] = useState<CostRow[]>((a?.costs ?? []).map((c, i) => ({ key: i, id: c.id, label: c.label, paid: n2(c.paid), vat: c.vat })));
  const [nextKey, setNextKey] = useState(1000);
  const [asking, setAsking] = useState<number | null>(null);
  const [month, setMonth] = useState(a?.closed?.month ?? monthStart(today));

  const closed = a?.closed ?? null;
  const locked = !!closed || !canEdit;
  const edit = <T,>(set: (v: T) => void) => (v: T) => { setMsg(""); set(v); };
  const pickType = (id: string) => {
    const t = types.find((x) => x.id === id);
    if (!t) return;
    edit(setType)(id); setTeamPct(String(t.teamPct)); if (t.usual.length || !a) setPeople(t.usual);
    if (!sup) { setSupPct(String(t.supervisorPct)); if (t.supervisorId) setSupId(t.supervisorId); }
  };
  const setCost = (key: number, o: Partial<CostRow>) => edit(setCosts)(costs.map((c) => (c.key === key ? { ...c, ...o } : c)));
  const dropCost = (key: number) => { setAsking(null); edit(setCosts)(costs.filter((c) => c.key !== key)); };

  // The same sums as in the database (activity_figures), so the shares move while typing.
  const income = a?.income ?? [], bills = a?.bills ?? [];
  const gross = income.reduce((x, r) => x + cents(r.gross), 0), net = income.reduce((x, r) => x + cents(r.net), 0);
  const billCost = bills.reduce((x, r) => x + cents(r.thb) + cents(r.tax), 0);
  const paid = costs.reduce((x, c) => x + cents(c.paid), 0) + billCost;
  const cost = costs.reduce((x, c) => x + counts(cents(c.paid), c.vat), 0) + billCost;
  const profit = net - cost, base = Math.max(profit, 0);
  const team = staff.filter((s) => people.includes(s.id));
  const pct = (t: string) => { const n = toNum(t); return Number.isNaN(n) ? 0 : n; };
  const teamAmt = closed ? cents(closed.team) : team.length ? Math.round((base * pct(teamPct)) / 100) : 0;
  const left = base - teamAmt;
  const supAmt = closed ? cents(closed.supervisor) : sup ? Math.round((left * pct(supPct)) / 100) : 0;
  const each = team.length ? Math.floor(teamAmt / team.length) : 0;
  const supName = staff.find((s) => s.id === supId)?.codename ?? "";
  const waiting = [...new Set(bills.filter((x) => !x.tax_known).map((x) => `${x.supplier} ${x.bill_no}`))];

  const paidOn = (cycle: string) => schedules.find((s) => s.cycle === cycle && s.period_end >= month)?.pay_date;
  const quarter = schedules.find((s) => s.cycle === "quarterly" && s.period_start <= month && month <= s.period_end);

  const check = () => {
    if (!name.trim()) return "Type the name.";
    if (to < from) return "The end date is before the start date.";
    if (Number.isNaN(toNum(price)) || toNum(price) < 0) return "Type the selling price as a number.";
    if (costs.some((c) => (c.label.trim() || c.paid.trim()) && (!c.label.trim() || !(cents(c.paid) > 0)))) return "Every cost needs a name and an amount.";
    const bad = (t: string) => !t.trim() || !(toNum(t) >= 0 && toNum(t) <= 100);
    if (bad(teamPct) || (sup && bad(supPct))) return "Type each share as a number from 0 to 100.";
    return "";
  };
  const now = {
    id: a?.id ?? null, name: name.trim(), type, price: price.trim() ? cents(price) / 100 : null, from, to, teamPct: toNum(teamPct), people: team.map((p) => p.id),
    supervisor: sup ? supId : null, supervisorPct: toNum(supPct) || 0, allCosts,
    costs: costs.filter((c) => c.label.trim() || c.paid.trim()).map((c) => ({ id: c.id, label: c.label.trim(), paid: cents(c.paid) / 100, vat: c.vat })),
  };
  const [saved] = useState(JSON.stringify(now));
  const touched = JSON.stringify(now) !== saved;
  const stops = !a || closed ? [] : [
    ...(touched ? ["Save your changes first."] : []),
    ...(waiting.length ? [`The tax of ${waiting.join(", ")} is not in yet.`] : []),
    ...(!allCosts ? ["Tick \"All costs are in\"."] : []),
    ...(gross <= 0 ? ["No money in is recorded yet."] : []),
    ...(!team.length ? ["Choose who receives the team share."] : []),
  ];
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = check();
    setMsg(bad);
    if (bad) return;
    startTransition(() => action(now));
  };
  const saveBar = canEdit && !closed && (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {msg || error ? <span role="alert" className="text-[13px] text-brand-red">{msg || error}</span> : <span className={note}>{!a ? "Money in and costs can be added later." : touched ? "Changes are not saved yet." : ""}</span>}
      <span className="flex gap-2">
        {(!a || touched) && <Link href={a ? `/activities/${a.id}` : "/activities"} onClick={a ? (e) => { e.preventDefault(); window.location.reload(); } : undefined} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-600">Cancel</Link>}
        <Submit busy={busy}>{a ? "Save changes" : "Save activity"}</Submit>
      </span>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {a && (
        <div className="flex flex-wrap items-start justify-between gap-4">
          {head}
          {canEdit && (closed ? (
            closed.locked ? <span className={note}>The round is checked, so it cannot be reopened. Correct it in the next round.</span>
              : <form action={reopenActivity}><input type="hidden" name="id" value={a.id} /><Submit variant="ghost">Reopen</Submit></form>
          ) : (
            <form action={closeActivity} className="flex max-w-md flex-col gap-1.5 sm:items-end">
              <input type="hidden" name="id" value={a.id} />
              <span className="flex flex-wrap items-end gap-2">
                <Field label="Close in"><select name="month" value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls}>{months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}</select></Field>
                {stops.length ? <button type="button" disabled className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white opacity-50">Close activity</button> : <Submit>Close activity</Submit>}
              </span>
              {stops.length > 0 && <span className={`${note} sm:text-right`}>Before closing: {stops.join(" ")}</span>}
            </form>
          ))}
        </div>
      )}

      <form id="activity" onSubmit={send} className="flex flex-col gap-6">
        <section className={card}>
          <h2 className={`${h2} mb-3`}>Details</h2>
          <div className="flex flex-wrap gap-3">
            <Field label="Name" className="flex-[2_1_260px]"><input value={name} onChange={(e) => edit(setName)(e.target.value)} disabled={locked} maxLength={120} className={`${inputCls} ${off}`} /></Field>
            <Field label="Type" className="flex-[1_1_180px]"><select value={type} onChange={(e) => pickType(e.target.value)} disabled={locked} className={`${inputCls} ${off}`}>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
            <Field label="Selling price (incl. VAT)" className="flex-[1_1_150px]"><input value={price} onChange={(e) => edit(setPrice)(e.target.value)} disabled={locked} inputMode="decimal" placeholder="0.00" className={`${inputCls} text-right ${off}`} /></Field>
            {([["From", from, setFrom], ["To", to, setTo]] as const).map(([label, value, set]) => (
              <div key={label} className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-slate-600">{label}</span>
                {locked ? <span className="py-2 text-sm font-semibold">{fmtDate(value)}</span> : <DatePick name={label} defaultValue={value} label={label} onChange={edit(set)} />}
              </div>
            ))}
          </div>
          {canEdit && <p className={`${note} mt-3`}>The type fills in the usual team and %. The selling price is for reference: profit uses the money that really came in.</p>}
        </section>

        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-6">
            {a && (
              <section className={card}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-[1_1_300px]"><h2 className={h2}>Money in</h2><p className={note}>{canEdit ? "Comes from Financial, Money in, and is changed there." : "Every receipt recorded for this activity."}</p></div>
                  {canEdit && !closed && <Link href={`/financial/money-in?activity=${a.id}`} data-edit className={ghost}>+ Add money in</Link>}
                </div>
                <table className="w-full border-collapse text-sm">
                  <thead><tr><th className={th}>Receipt</th><th className={`${th} text-right`}>Incl. VAT</th><th className={`${th} text-right`}>Without VAT</th></tr></thead>
                  <tbody>
                    {income.map((r) => (
                      <tr key={r.id}>
                        <td className={td}>{office ? <Link href={`/financial/money-in?m=${r.date.slice(0, 7)}`} className="text-navy hover:underline">{r.receipt_no}</Link> : r.receipt_no}<span className="block text-[13px] text-slate-500">{fmtDate(r.date)}</span></td>
                        <td className={`${td} text-right`}>{baht(Number(r.gross))}</td><td className={`${td} text-right`}>{baht(Number(r.net))}</td>
                      </tr>
                    ))}
                    {!income.length && <tr><td colSpan={3} className={`${td} text-slate-500`}>No money in yet.</td></tr>}
                    <tr className="font-semibold"><td className="py-2">Total</td><td className="px-2 py-2 text-right">{b(gross)}</td><td className="py-2 pl-2 text-right">{b(net)}</td></tr>
                  </tbody>
                </table>
              </section>
            )}

            <section className={card}>
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-[1_1_300px]">
                  <h2 className={h2}>Costs</h2>
                  {canEdit && <p className={note}>Type the full amount paid. Tick VAT when there is a tax invoice to claim: the cost then counts without VAT. No tick for foreign bills or bills without VAT.</p>}
                </div>
                {!locked && <button type="button" data-edit onClick={() => { edit(setCosts)([...costs, { key: nextKey, id: null, label: "", paid: "", vat: true }]); setNextKey(nextKey + 1); }} className={ghost}>+ Add a cost</button>}
              </div>
              <div className="flex flex-col">
                <div className="hidden grid-cols-[minmax(0,1fr)_3.5rem_8.5rem_7rem_4.5rem] gap-3 border-b border-slate-200 pb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase sm:grid"><span>Item</span><span>VAT 7%</span><span className="text-right">Paid</span><span className="text-right">Counts as</span><span /></div>
                {costs.map((c, i) => (
                  <div key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-slate-100 py-2.5 sm:grid-cols-[minmax(0,1fr)_3.5rem_8.5rem_7rem_4.5rem]">
                    <input aria-label={`Cost ${i + 1}: item`} value={c.label} onChange={(e) => setCost(c.key, { label: e.target.value })} disabled={locked} maxLength={200} placeholder="What it was" className={`${inputCls} col-span-2 sm:col-span-1 ${off}`} />
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label={`Cost ${i + 1}: has VAT to claim`} checked={c.vat} onChange={(e) => setCost(c.key, { vat: e.target.checked })} disabled={locked} className="size-4 accent-navy" /><span className="sm:hidden">VAT 7%</span></label>
                    <input aria-label={`Cost ${i + 1}: paid`} value={c.paid} onChange={(e) => setCost(c.key, { paid: e.target.value })} disabled={locked} inputMode="decimal" placeholder="0.00" className={`${inputCls} text-right ${off}`} />
                    <span className="text-sm sm:text-right"><span className="text-slate-500 sm:hidden">Counts as </span>{b(counts(cents(c.paid), c.vat))}</span>
                    <span className="text-right">{!locked && asking !== c.key && <button type="button" aria-label={`Delete cost ${i + 1}`} onClick={() => (c.label.trim() || c.paid.trim() ? setAsking(c.key) : dropCost(c.key))} className={ghost}>Delete</button>}</span>
                    {asking === c.key && (
                      <span className="col-span-full flex flex-wrap items-center gap-2 text-[13px] text-slate-600">Delete this?
                        <button type="button" onClick={() => dropCost(c.key)} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-brand-red">Yes, delete</button>
                        <button type="button" onClick={() => setAsking(null)} className={ghost}>Keep</button></span>
                    )}
                  </div>
                ))}
                {bills.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-100 py-2.5 text-sm">
                    <span className="min-w-0 break-words">{l.label}
                      <span className="block text-[13px] text-slate-500">{office ? <Link href={`/financial/bills?edit=${l.bill_id}#form`} className="text-navy hover:underline">{l.supplier} {l.bill_no}</Link> : `${l.supplier} ${l.bill_no}`}
                        {l.tax_known ? cents(l.tax) > 0 && ` · tax ${baht(Number(l.tax))} included` : <span className="text-amber-800"> · tax not in yet</span>}</span></span>
                    <span>{b(cents(l.thb) + cents(l.tax))}</span>
                  </div>
                ))}
                {!costs.length && !bills.length && <p className={`${note} border-b border-slate-100 py-3`}>No costs yet.</p>}
                <div className="flex flex-wrap justify-between gap-3 py-2.5 text-sm font-semibold"><span>Total</span><span>Paid {b(paid)} · counts as {b(cost)}</span></div>
              </div>
              <label className="mt-1 flex items-center gap-2 text-sm"><input type="checkbox" checked={allCosts} onChange={(e) => edit(setAllCosts)(e.target.checked)} disabled={locked} className="size-4 accent-navy" />All costs are in, tax included</label>
            </section>
          </div>

          <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-6">
            <section className={card}>
              <h2 className={`${h2} mb-3`}>Team</h2>
              <Field label="Share of profit (%)" className="max-w-40"><input value={teamPct} onChange={(e) => edit(setTeamPct)(e.target.value)} disabled={locked} inputMode="decimal" className={`${inputCls} text-right ${off}`} /></Field>
              <fieldset className="mt-3">
                <legend className="mb-1.5 text-[13px] font-medium text-slate-600">Who receives it (split equally)</legend>
                {locked ? <p className="text-sm">{team.map((p) => p.codename).join(", ") || "Not chosen yet"}</p> : (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                    {staff.map((p) => (
                      <label key={p.id} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={people.includes(p.id)} onChange={() => edit(setPeople)(people.includes(p.id) ? people.filter((x) => x !== p.id) : [...people, p.id])} className="size-4 accent-navy" />{p.codename}</label>
                    ))}
                  </div>
                )}
              </fieldset>
            </section>
            <section className={card}>
              <h2 className={`${h2} mb-3`}>Supervisor</h2>
              {locked ? <p className="text-sm">{sup ? `${supName}, ${toNum(supPct)}%` : "None"}</p> : <>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sup} onChange={(e) => edit(setSup)(e.target.checked)} className="size-4 accent-navy" />This activity has a supervisor</label>
                {sup && (
                  <div className="mt-3 flex gap-3">
                    <Field label="Name" className="flex-1"><select value={supId} onChange={(e) => edit(setSupId)(e.target.value)} className={inputCls}>{staff.map((p) => <option key={p.id} value={p.id}>{p.codename}</option>)}</select></Field>
                    <Field label="Share (%)" className="w-24"><input value={supPct} onChange={(e) => edit(setSupPct)(e.target.value)} inputMode="decimal" className={`${inputCls} text-right`} /></Field>
                  </div>
                )}
              </>}
              <p className={`${note} mt-3`}>Taken from what is left after the team. Paid every quarter.</p>
            </section>
          </aside>
        </div>
        {!a && saveBar}

        {a && (
          <div className="flex flex-wrap items-start gap-6">
            <section className={`${card} flex-[999_1_520px]`}>
              <h2 className={`${h2} mb-3`}>Profit and shares</h2>
              <dl className="text-sm">
                <Line label="Profit" how={`${b(net)} - ${b(cost)}`} amount={b(profit)} strong />
                <Line label={`Team ${pct(teamPct)}%`} how={team.length ? teamAmt ? team.map((p, i) => `${p.codename} ${b(each + (i < teamAmt - each * team.length ? 1 : 0))}`).join(" · ") : "Nothing to share" : "Choose who receives it"} amount={b(teamAmt)} />
                {sup && <Line label={`Supervisor ${pct(supPct)}%`} how={`of ${b(left)} left · ${supName}`} amount={b(supAmt)} />}
                <Line label="APSthai keeps" how="" amount={b(profit - teamAmt - supAmt)} strong />
              </dl>
              <p className={`${note} mt-3`}>{closed ? "" : "The figures so far. "}Shares are before WHT. A loss pays nothing and is never taken from another activity.</p>
            </section>
            <section className={`${card} flex-[1_1_280px]`}>
              <h2 className={`${h2} mb-3`}>Payout dates</h2>
              <dl className="flex flex-col gap-2 text-sm">
                <div className="flex justify-between gap-3"><dt>{closed ? "Closed in" : "If closed in"}</dt><dd>{fmtMonth(month)}</dd></div>
                <div className="flex justify-between gap-3"><dt>Team paid</dt><dd className="font-semibold whitespace-nowrap">{teamAmt ? fmtDate(closed ? closed.teamPaid : paidOn("next_month")) || "Not set up yet" : "Nothing to pay"}</dd></div>
                {sup && <div className="flex justify-between gap-3"><dt>Supervisor paid{quarter && <span className="block text-[13px] text-slate-500">Quarter {fmtMonth(quarter.period_start)} - {fmtMonth(quarter.period_end)}</span>}</dt>
                  <dd className="font-semibold whitespace-nowrap">{supAmt ? fmtDate(closed ? closed.supervisorPaid : paidOn("quarterly")) || "Not set up yet" : "Nothing to pay"}</dd></div>}
              </dl>
              <p className={`${note} mt-3`}>Closing locks the figures. It can be reopened until the round is checked.</p>
            </section>
          </div>
        )}
        {a && saveBar}
      </form>

      {a && canEdit && (
        <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div><h2 className={h2}>Delete this activity</h2>
            <p className={note}>{closed ? "Closed. Reopen it first." : income.length || costs.length || bills.length ? "Possible only when it has no money in and no costs. Delete those first." : "Nothing is recorded here, so it can be deleted."}</p></div>
          {!closed && !income.length && !costs.length && !bills.length && <DeleteButton action={deleteActivity} fields={{ id: a.id }} question="Delete this?" />}
        </section>
      )}
    </div>
  );
}

function Line({ label, how, amount, strong = false }: { label: string; how: string; amount: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-2.5 last:border-0">
      <dt className={strong ? "font-semibold" : ""}>{label}{how && <span className="block text-[13px] font-normal text-slate-500">{how}</span>}</dt>
      <dd className={`whitespace-nowrap ${strong ? "font-semibold" : ""}`}>{amount}</dd>
    </div>
  );
}
