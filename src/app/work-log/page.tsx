import Link from "next/link";
import { btnSmall } from "@/components/buttons";
import { AppShell } from "@/components/app-shell";
import { DeleteButton } from "@/components/delete-button";
import { Flash } from "@/components/flash";
import { getMe, isViewer, notLeft, seesAll } from "@/lib/auth";
import { addMonths, fmtDate, fmtMonth, todayBangkok } from "@/lib/dates";
import { baht } from "@/lib/fin";
import { deleteItem } from "./actions";
import { ItemForm, type FormType } from "./item-form";
import { PeriodSelect } from "./period-select";

type TypeRow = {
  id: string; name: string; unit: string; date_label: string; has_link: boolean; counts_many: boolean; admin_only: boolean;
  cycle: string; off_from: string | null; people: { staff_id: string }[]; rates: { rate: number; from_date: string }[]; work_items: { count: number }[];
};
type Item = {
  id: string; date: string; link: string | null; title: string | null; qty: number; rate: number; created_by: string | null;
  people: { staff_id: string; amount: number; staff: { codename: string } }[];
};
type Period = { period_start: string; period_end: string; pay_date: string };

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const tile = "flex min-w-0 flex-col gap-1 rounded-xl border border-slate-200 bg-white px-[18px] py-4";
const th = "border-b border-slate-200 px-4 py-2.5 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase";
const td = "border-b border-slate-100 px-4 py-3";

// Work that is paid per piece. The tabs, rates and usual people come from Admin, Types.
export default async function WorkLogPage({ searchParams }: { searchParams: Promise<{ t?: string; p?: string; edit?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  const sp = await searchParams;
  const today = todayBangkok();
  const admin = me.role === "admin";
  const [typeRes, schedRes, staffRes] = await Promise.all([
    sb.from("piece_types").select("id, name, unit, date_label, has_link, counts_many, admin_only, cycle, off_from, people:piece_type_people(staff_id), rates:piece_rates(rate, from_date), work_items(count)")
      .order("sort_order").order("created_at"),
    sb.from("payout_schedules").select("cycle, period_start, period_end, pay_date").in("cycle", ["next_month", "quarterly"]).order("period_start"),
    sb.from("staff").select("id, codename").eq("active", true).eq("role", "staff").or(notLeft(today)).order("codename"),
  ]);
  for (const r of [typeRes, schedRes, staffRes]) if (r.error) throw new Error(r.error.message);
  // A type switched off keeps its tab only while it has items to show.
  const types = ((typeRes.data ?? []) as unknown as TypeRow[]).filter((t) => !t.off_from || t.off_from > today || (t.work_items[0]?.count ?? 0) > 0);
  const t = types.find((x) => x.id === sp.t) ?? types[0];
  const head = (
    <div>
      <h1 className="text-2xl font-semibold text-slate-900">Work log</h1>
      <p className="mt-0.5 text-sm text-slate-500">Work that is paid per piece, not per case.</p>
    </div>
  );
  if (!t) return <AppShell active="/work-log">{head}<p className="text-sm text-slate-500">{admin ? "No types yet." : "You are not in any of this work yet."}{admin && <> Add one in <Link href="/admin/types" className="text-navy underline">Admin, Types</Link>.</>}</p></AppShell>;

  const scheds = ((schedRes.data ?? []) as (Period & { cycle: string })[]).filter((x) => x.cycle === t.cycle);
  const firstRate = t.rates.map((r) => r.from_date).sort()[0] ?? today;
  // Before the first rate starts, open on the day it starts: nothing can be added earlier.
  const start = firstRate > today ? firstRate : today;
  const want = /^\d{4}-\d{2}-\d{2}$/.test(sp.p ?? "") ? sp.p! : start;
  const inP = (x: Period, d: string) => x.period_start <= d && d <= x.period_end;
  const period = scheds.find((x) => inP(x, want)) ?? scheds.find((x) => inP(x, start));
  if (!period) return <AppShell active="/work-log">{head}<p className="text-sm text-slate-500">No pay dates are set up for this period yet.</p></AppShell>;
  const label = (x: Period) => (t.cycle === "quarterly" ? `${fmtMonth(x.period_start)} - ${fmtMonth(x.period_end)}` : fmtMonth(x.period_start));
  const options = scheds.filter((x) => (x.period_end >= firstRate && x.period_start <= start) || x === period).reverse();

  const [itemRes, roundRes] = await Promise.all([
    sb.from("work_items").select("id, date, link, title, qty, rate, created_by, people:work_item_people(staff_id, amount, staff:staff!work_item_people_staff_id_fkey(codename))")
      .eq("type_id", t.id).gte("date", period.period_start).lte("date", period.period_end).order("date", { ascending: false }).order("created_at", { ascending: false }),
    sb.rpc("work_item_rounds", { p_type: t.id, p_from: period.period_start, p_to: period.period_end }),
  ]);
  for (const r of [itemRes, roundRes]) if (r.error) throw new Error(r.error.message);
  const items = ((itemRes.data ?? []) as unknown as Item[]).map((i) => ({ ...i, people: [...i.people].sort((a, b) => a.staff.codename.localeCompare(b.staff.codename)) }));
  const rounds = new Map(((roundRes.data ?? []) as { item_id: string; pay_date: string; locked: boolean }[]).map((r) => [r.item_id, r]));
  const canChange = (i: Item) => (admin || i.created_by === me.id) && !rounds.get(i.id)?.locked;

  const here = `/work-log?t=${t.id}&p=${period.period_start}`;
  const editing = items.find((i) => i.id === sp.edit && canChange(i) && !(t.admin_only && !admin));
  const nameOf = (i: Item) => i.title ?? (t.counts_many ? `${cap(t.unit)}s` : cap(t.unit));
  const count = items.reduce((a, i) => a + i.qty, 0);
  const total = items.reduce((a, i) => a + i.qty * Number(i.rate), 0);
  const sums = new Map<string, number>();
  if (seesAll(me)) for (const p of t.people) { const s = (staffRes.data ?? []).find((x) => x.id === p.staff_id); if (s) sums.set(s.codename, 0); }
  else sums.set(me.codename, 0);
  for (const i of items) for (const p of i.people) if (seesAll(me) || p.staff_id === me.id) sums.set(p.staff.codename, (sums.get(p.staff.codename) ?? 0) + Number(p.amount));
  const usualRate = [...t.rates].filter((r) => r.from_date <= (start > period.period_end ? period.period_end : start)).sort((a, b) => b.from_date.localeCompare(a.from_date))[0]?.rate;
  const off = !!t.off_from && t.off_from <= start;
  const staffIds = new Set((staffRes.data ?? []).map((x) => x.id as string));
  const formType: FormType = { ...t, rates: t.rates.map((r) => ({ ...r, rate: Number(r.rate) })), usual: t.people.map((p) => p.staff_id).filter((id) => staffIds.has(id)) };
  // While editing, people already on the item stay in the list, even if they have left since.
  const formStaff = [...(staffRes.data ?? []) as { id: string; codename: string }[],
    ...(editing?.people ?? []).filter((p) => !staffIds.has(p.staff_id)).map((p) => ({ id: p.staff_id, codename: p.staff.codename }))];
  const newDate = inP(period, start) ? start : period.period_end < start ? period.period_end : period.period_start;

  const itemForm = (i?: Item) => (
    <ItemForm key={i ? i.id : `${t.id}${period.period_start}${items.length}`} type={formType} date={newDate} staff={formStaff} admin={admin} cancelHref={here}
      item={i && { id: i.id, name: nameOf(i), date: i.date, link: i.link, title: i.title, qty: i.qty, rate: Number(i.rate), staff: i.people.map((p) => p.staff_id) }} />
  );
  const formNote = <p className="text-[13px] text-slate-500">{t.has_link ? "The same link cannot be added twice. " : ""}The amount is split equally between the people ticked.</p>;

  return (
    <AppShell active="/work-log">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {head}
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <nav aria-label="Type of work" className="flex flex-wrap gap-1 rounded-lg bg-slate-200 p-1 text-sm">
            {types.map((x) => (
              <Link key={x.id} href={`/work-log?t=${x.id}`} aria-current={x.id === t.id ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 ${x.id === t.id ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{x.name}</Link>
            ))}
          </nav>
          {admin && <span className="text-[13px] text-slate-500">This list comes from <Link href="/admin/types" className="text-navy hover:underline">Admin, Types</Link>.</span>}
        </div>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      {!isViewer(me) && !off && (admin || !t.admin_only) && (
        <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Add to {t.name}</h2>
          {itemForm()}
          {formNote}
        </section>
      )}
      {off && <p className="rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-600">{t.name} is switched off from {fmtDate(t.off_from)}. Its items and payouts stay.</p>}
      {!admin && !isViewer(me) && t.admin_only && <p className="text-sm text-slate-500">Only admin adds these.</p>}

      <PeriodSelect type={t.id} value={period.period_start} options={options.map((x) => ({ value: x.period_start, label: label(x) }))} />
      <div className="grid gap-3 md:grid-cols-3">
        <div className={tile}>
          <span className="text-[13px] text-slate-500">{cap(t.unit)}s</span>
          <span className="text-[28px] leading-tight font-semibold text-slate-900">{count}</span>
          {usualRate !== undefined && <span className="text-[13px] text-slate-500">Usual rate {baht(Number(usualRate))} each</span>}
        </div>
        <div className={tile}>
          <span className="text-[13px] text-slate-500">Total before WHT</span>
          <span className="text-[28px] leading-tight font-semibold text-slate-900">{baht(total)}</span>
          <span className="text-[13px] text-slate-500">Paid {fmtDate(period.pay_date)}, checked in early {fmtMonth(addMonths(period.pay_date, -1))}</span>
        </div>
        <div className={tile}>
          <span className="text-[13px] text-slate-500">{seesAll(me) ? "Each person gets" : "You get"}</span>
          {[...sums].sort(([a], [b]) => a.localeCompare(b)).map(([n, v]) => <span key={n} className="flex justify-between gap-3 text-sm"><span>{n}</span><strong>{baht(v)}</strong></span>)}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="relative overflow-x-auto">
          <table className="w-full sm:min-w-[640px] border-collapse text-sm">
            <thead><tr><th className={th}>{t.date_label}</th><th className={th}>Item</th><th className={`${th} hidden sm:table-cell`}>Paid to</th><th className={`${th} hidden text-right sm:table-cell`}>Amount</th><th className={`${th} hidden sm:table-cell`} /></tr></thead>
            <tbody>
              {items.map((i) => {
                const r = rounds.get(i.id);
                const who = i.people.map((p) => p.staff.codename).join(", ") + (i.people.length > 2 ? ` (${i.people.length})` : "");
                const buttons = r?.locked ? <span className="text-xs text-slate-500">Locked: round checked</span> : canChange(i) && (
                <span className="inline-flex flex-wrap gap-1.5 sm:justify-end">
                  <Link href={`${here}&edit=${i.id}`} scroll={false} data-edit aria-label={`Edit ${nameOf(i)}`} className={btnSmall}>Edit</Link>
                  <DeleteButton small action={deleteItem} fields={{ id: i.id, type: t.id, p: period.period_start }} question="Delete this?" />
                </span>
              );
                return [
                  <tr key={i.id} className={editing?.id === i.id ? "bg-navy-50" : ""}>
                    <td className={`${td} whitespace-nowrap`}>{fmtDate(i.date)}</td>
                    <td className={`${td} max-w-72 break-words`}>
                      {i.link ? <a href={i.link} target="_blank" rel="noopener noreferrer" className="text-navy underline">{nameOf(i)}</a> : nameOf(i)}{t.counts_many && ` × ${i.qty}`}
                      {r && r.pay_date !== period.pay_date && <span className="block text-[13px] text-slate-500">Added late, paid {fmtDate(r.pay_date)}</span>}
                      {/* On a phone the rest of the row sits under the name. */}
                      <span className="mt-1 block text-[13px] text-slate-500 sm:hidden">{baht(i.qty * Number(i.rate))} · {who}</span>
                      <span className="mt-2 block sm:hidden">{buttons}</span>
                    </td>
                    <td className={`${td} hidden sm:table-cell`}>{who}</td>
                    <td className={`${td} hidden text-right font-medium sm:table-cell`}>{baht(i.qty * Number(i.rate))}</td>
                    <td className={`${td} hidden text-right sm:table-cell`}>{buttons}</td>
                  </tr>,
                  editing?.id === i.id && (
                    <tr key={`${i.id}-e`}><td colSpan={5} className="border-b border-slate-200 bg-slate-50 px-4 py-4">
                      <div className="flex flex-col gap-4"><h3 className="text-sm font-semibold text-slate-900">Edit: {nameOf(i)}, {fmtDate(i.date)}</h3>{itemForm(i)}{formNote}</div>
                    </td></tr>
                  ),
                ];
              })}
              {!items.length && <tr><td colSpan={5} className={`${td} text-slate-500`}>Nothing in {label(period)} yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-3.5 text-[13px] text-slate-500">
          {plural(items.length, "item")}. The amount and the people are saved with each item, so a later change in Types does not touch old items.
          Every item can be edited or deleted until its round is marked as checked{admin ? "" : ", by the person who added it or admin"}.
        </p>
      </section>
    </AppShell>
  );
}
