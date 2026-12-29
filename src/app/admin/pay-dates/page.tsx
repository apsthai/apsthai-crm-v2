import Link from "next/link";
import { redirect } from "next/navigation";
import { btn, btnSmall, formEnd } from "@/components/buttons";
import { AppShell } from "@/components/app-shell";
import { DatePick } from "@/components/date-pick";
import { DeleteButton } from "@/components/delete-button";
import { Flash } from "@/components/flash";
import { Submit } from "@/components/submit";
import { getMe, seesAll } from "@/lib/auth";
import { addMonths, fmtDate, fmtMonth, todayBangkok } from "@/lib/dates";
import { Pill } from "@/components/pill";
import { rowForm, stickyEdit, stickyName } from "@/components/table";
import { AdminHeader } from "../tabs";
import { addPayMonths, deleteLastPayMonth, savePayDates } from "./actions";

type Row = { cycle: string; period_start: string; period_end: string; pay_date: string; partner_pay_date: string | null };
type Payout = { recipient_type: string; pay_date: string; status: string };

const th = "border-b border-slate-200 px-5 py-2.5 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase";
const td = "border-b border-slate-100 px-5 py-3 align-top";
const ghost = btnSmall;
const LOOK = { Paid: "green", Checked: "blue", "Not checked": "yellow" } as const;

// When the money of each month is paid out. The rounds paid every 3 months go with the team round of their last month.
export default async function PayDatesPage({ searchParams }: { searchParams: Promise<{ edit?: string; all?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const sp = await searchParams;
  const today = todayBangkok();
  const [schedRes, payRes] = await Promise.all([
    sb.from("payout_schedules").select("cycle, period_start, period_end, pay_date, partner_pay_date").in("cycle", ["next_month", "quarterly"]).order("period_start"),
    sb.from("payouts").select("recipient_type, pay_date, status"),
  ]);
  for (const r of [schedRes, payRes]) if (r.error) throw new Error(r.error.message);
  const all = (schedRes.data ?? []) as Row[];
  const payouts = (payRes.data ?? []) as Payout[];
  const months = all.filter((r) => r.cycle === "next_month");
  const quarterOf = new Map(all.filter((r) => r.cycle === "quarterly").map((r) => [r.period_end, r]));
  const last = months[months.length - 1];

  const partnerDate = (r: Row) => r.partner_pay_date ?? r.pay_date;
  const round = (kind: string, date: string) => {
    const ps = payouts.filter((p) => p.recipient_type === kind && p.pay_date === date);
    if (!ps.length) return null;
    return ps.every((p) => p.status === "paid") ? "Paid" as const : ps.some((p) => p.status !== "draft") ? "Checked" as const : "Not checked" as const;
  };
  const locked = (state: ReturnType<typeof round>) => state === "Paid" || state === "Checked";
  // Months still to pay out; the finished ones are behind a link.
  const open = months.filter((r) => r.pay_date >= today || partnerDate(r) >= today || round("staff", r.pay_date) === "Not checked" || round("partner", partnerDate(r)) === "Not checked");
  const shown = sp.all ? months : open;
  const hidden = months.length - open.length;
  const tag = (state: ReturnType<typeof round>) => state && <Pill tone={LOOK[state]} className="ml-2">{state}</Pill>;

  return (
    <AppShell active="/admin/pay-dates">
      <AdminHeader active="/admin/pay-dates" />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex-[1_1_360px]">
            <h2 className="text-base font-semibold">Pay dates</h2>
            <p className="text-[13px] text-slate-500">
              {last ? <>Set up to money in of <b className="text-slate-900">{fmtMonth(last.period_start)}</b>. </> : null}
              Work paid every 3 months goes out with the team round of its last month.
            </p>
          </div>
          {last && (
            <form action={addPayMonths} className="flex flex-wrap items-center gap-2 text-sm">
              <select key={last.period_start} name="count" defaultValue="12" aria-label="How many months to add" className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                {[1, 3, 6, 12].map((n) => <option key={n} value={n}>{n === 1 ? "1 month" : `${n} months`}, to {fmtMonth(addMonths(last.period_start, n))}</option>)}
              </select>
              <Submit variant="ghost">+ Add</Submit>
            </form>
          )}
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead><tr className="bg-white">{["Money in", "Check in", "Team paid", "Partners paid", "Every 3 months", ""].map((h, i) => <th key={i} className={`${th} ${i === 0 ? stickyName : i === 5 ? stickyEdit : ""}`}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((r) => {
                const key = r.period_start.slice(0, 7);
                const q = quarterOf.get(r.period_end);
                const team = round("staff", r.pay_date), partner = round("partner", partnerDate(r));
                const done = locked(team) && locked(partner);
                const editing = sp.edit === key && !done;
                const keep = sp.all ? "&all=1" : "";
                return [
                  <tr key={key} className={editing ? "bg-slate-50" : "bg-white"}>
                    <td className={`${td} font-semibold text-slate-900 ${stickyName}`}>{fmtMonth(r.period_start)}</td>
                    <td className={td}>{fmtMonth(addMonths(r.period_start, 1))}</td>
                    <td className={td}>{fmtDate(r.pay_date)}{tag(team)}</td>
                    <td className={td}>{fmtDate(partnerDate(r))}{tag(partner)}</td>
                    <td className={td}>{q ? `${fmtMonth(q.period_start)} - ${fmtMonth(q.period_end)}` : ""}</td>
                    <td className={`${td} text-right ${stickyEdit}`}>
                      {done ? <span className="text-xs text-slate-500">Locked: round checked</span> : editing
                        ? <Link href={`/admin/pay-dates${sp.all ? "?all=1" : ""}`} scroll={false} className={ghost}>Close</Link>
                        : <Link href={`/admin/pay-dates?edit=${key}${keep}`} scroll={false} data-edit aria-label={`Edit ${fmtMonth(r.period_start)}`} className={ghost}>Edit</Link>}
                    </td>
                  </tr>,
                  editing && (
                    <tr key={`${key}-e`}><td colSpan={6} className="border-b border-slate-200 bg-slate-50 px-5 py-4"><div className={rowForm}>
                      <form key={`${r.pay_date}|${r.partner_pay_date}`} action={savePayDates} className="flex flex-wrap items-end gap-x-6 gap-y-3">
                        <input type="hidden" name="month" value={r.period_start} />
                        <When label="Team paid" name="team" date={r.pay_date} locked={locked(team)} />
                        <When label="Partners paid" name="partner" date={partnerDate(r)} locked={locked(partner)} />
                        <div className={`${formEnd} ml-auto`}><Link href={`/admin/pay-dates${sp.all ? "?all=1" : ""}`} scroll={false} className={btn}>Cancel</Link><Submit>Save changes</Submit></div>
                      </form>
                      <p className="mt-3 text-[13px] text-slate-500">What is already in this round moves to the new date. Once somebody in it is checked or paid, the date is locked.</p>
                      {r === last && r.period_start > today && !team && !partner && (
                        <div className="mt-3 border-t border-slate-200 pt-3"><DeleteButton action={deleteLastPayMonth} fields={{ month: r.period_start }} label="Delete this month" question={`Delete the pay dates of ${fmtMonth(r.period_start)}?`} /></div>
                      )}
                    </div></td></tr>
                  ),
                ];
              })}
              {!shown.length && <tr><td colSpan={6} className={`${td} text-slate-500`}>No months ahead. Add the next ones above.</td></tr>}
            </tbody>
          </table>
        </div>
        {hidden > 0 && (
          <p className="px-5 py-3.5 text-[13px]">
            <Link href={sp.all ? "/admin/pay-dates" : "/admin/pay-dates?all=1"} scroll={false} className="text-navy hover:underline">{sp.all ? "Hide the finished months" : `Show ${hidden} finished ${hidden === 1 ? "month" : "months"}`}</Link>
          </p>
        )}
      </section>
    </AppShell>
  );
}

function When({ label, name, date, locked }: { label: string; name: string; date: string; locked: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] font-medium text-slate-600">{label}</span>
      {locked ? <><input type="hidden" name={name} value={date} /><span className="py-2 text-sm">{fmtDate(date)} (locked)</span></>
        : <DatePick name={name} defaultValue={date} label={label} />}
    </div>
  );
}
