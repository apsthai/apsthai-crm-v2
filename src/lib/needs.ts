import { cache } from "react";
import { getMe, seesAll } from "./auth";
import { addDays, daysBetween, fmtDate, fmtMonth, todayBangkok } from "./dates";
import { money } from "./fin";

export type Need = { key: string; what: string; about: string; pill: string; tone: "late" | "wait" | "plain"; href: string; button: string; sort: number };

const PAY_SOON = 7; // days before the pay date that a round shows up
const INVOICE_DAYS = 30; // an invoice is late after this many days
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] ?? null : x);

// What is waiting for Admin, most urgent first. A line goes away by itself once the thing is done.
// The number on the menu is the number of lines, so both come from here.
export const loadNeeds = cache(async (): Promise<Need[]> => {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) return [];
  const today = todayBangkok();
  const [pay, scheds, inv, pend, staff, schools, bill] = await Promise.all([
    sb.from("payouts").select("recipient_type, pay_date, status, total, staff:staff!payouts_staff_id_fkey(leaving_date)").neq("status", "paid").lte("pay_date", addDays(today, PAY_SOON)),
    sb.from("payout_schedules").select("period_start, pay_date, partner_pay_date").eq("cycle", "next_month"),
    sb.from("invoices").select("id, invoice_no, date, bill_to_name, currency, total, invoice_lines(id)").in("status", ["issued", "partially_paid"]).lt("date", addDays(today, -INVOICE_DAYS)).order("date"),
    sb.from("stage_updates").select("id, date, created_by, case_id, application_id, case:cases(student:students(codename), category:categories(name_en), applications(id, result, commissionable_fee, product:products(income_terms(rate_pct))))").eq("approval", "pending").order("date"),
    sb.from("staff").select("id, codename"),
    sb.from("schools").select("id", { count: "exact", head: true }).eq("active", true).like("notes", "Added by%"),
    sb.from("receivables").select("id", { count: "exact", head: true }).eq("status", "expected").lte("follow_up_on", today),
  ]);
  for (const r of [pay, scheds, inv, pend, staff, schools, bill]) if (r.error) throw new Error(r.error.message);
  const out: Need[] = [];

  // Rounds to pay. Someone who left before the pay date is never paid, so that is not waiting.
  type Pay = { recipient_type: string; pay_date: string; status: string; total: number; staff: { leaving_date: string | null } | { leaving_date: string | null }[] | null };
  const rounds = new Map<string, Pay[]>();
  for (const p of (pay.data ?? []) as unknown as Pay[]) {
    const left = one(p.staff)?.leaving_date;
    if ((left && left <= p.pay_date) || Number(p.total) === 0) continue;
    const k = `${p.recipient_type}|${p.pay_date}`;
    rounds.set(k, [...(rounds.get(k) ?? []), p]);
  }
  for (const [k, ps] of rounds) {
    const { recipient_type: type, pay_date: day } = ps[0];
    const partner = type === "partner";
    const period = (scheds.data ?? []).find((x) => (partner ? x.partner_pay_date ?? x.pay_date : x.pay_date) === day)?.period_start as string | undefined;
    const d = daysBetween(today, day);
    out.push({
      key: k, what: partner ? "Pay the partners" : "Pay the team", sort: d - 1000,
      about: `${period ? `Money in of ${fmtMonth(period)} · ` : ""}${partner ? plural(ps.length, "partner") : plural(ps.length, "person", "people")} · ${ps.some((p) => p.status === "draft") ? "round not checked yet" : "checked, not paid yet"}`,
      pill: d < 0 ? `${plural(-d, "day")} late` : d === 0 ? "Due today" : d === 1 ? "Due tomorrow" : `Due ${fmtDate(day)}`, tone: d <= 0 ? "late" : "wait",
      href: period ? `/financial/payouts?m=${period.slice(0, 7)}` : "/financial/payouts", button: "Open round",
    });
  }

  for (const i of (inv.data ?? []) as { id: string; invoice_no: string | null; date: string; bill_to_name: string | null; currency: string; total: number; invoice_lines: unknown[] }[]) {
    const age = daysBetween(i.date, today);
    out.push({ key: i.id, what: "Invoice not paid", about: [i.bill_to_name, i.invoice_no, money(Number(i.total), i.currency), `sent ${age} days ago`].filter(Boolean).join(" · "),
      pill: `${plural(age - INVOICE_DAYS, "day")} late`, tone: "late", href: `/financial/invoices/${i.id}`, button: "Open invoice", sort: -age });
  }

  const who = new Map((staff.data ?? []).map((x) => [x.id as string, x.codename as string]));
  type Pend = { id: string; date: string; created_by: string | null; case_id: string; application_id: string | null;
    case: { student: { codename: string }; category: { name_en: string }; applications: { id: string; result: string; commissionable_fee: number | null; product: { income_terms: { rate_pct: number | null }[] } }[] } };
  for (const p of (pend.data ?? []) as unknown as Pend[]) {
    // The same rule as on the Approvals page: a school paid by % of the fee needs the fee first.
    const noFee = p.case.applications.some((a) => (!p.application_id || a.id === p.application_id) && !["rejected", "withdrawn"].includes(a.result)
      && a.commissionable_fee === null && a.product.income_terms.some((t) => t.rate_pct !== null));
    out.push({ key: p.id, what: "Approve a success", about: `${p.case.student.codename} · ${p.case.category.name_en} · sent by ${p.created_by ? who.get(p.created_by) ?? "someone" : "System"}${noFee ? " · school fee missing" : ""}`,
      pill: noFee ? "Fee missing" : `Since ${fmtDate(p.date)}`, tone: noFee ? "wait" : "plain", href: noFee ? `/cases/${p.case_id}` : "/approvals", button: noFee ? "Add the fee" : "Review", sort: 1000 - daysBetween(p.date, today) });
  }

  if (bill.count) out.push({ key: "bill", what: `Bill ${plural(bill.count, "amount")}`, about: "The day to remind you has come", pill: "To bill", tone: "wait", href: "/financial", button: "Open To collect", sort: 2000 });
  if (schools.count) out.push({ key: "schools", what: `Check the rate of ${plural(schools.count, "new school")}`, about: "Added by staff · 10% is only the starting rate", pill: "To check", tone: "plain", href: "/admin/schools", button: "Open schools", sort: 3000 });
  return out.sort((a, b) => a.sort - b.sort);
});
