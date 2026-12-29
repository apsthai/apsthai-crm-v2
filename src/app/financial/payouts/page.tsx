import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { btn, btnSmall, formEnd } from "@/components/buttons";
import { AppShell } from "@/components/app-shell";
import { DatePick } from "@/components/date-pick";
import { Field, inputCls } from "@/components/fields";
import { Flash } from "@/components/flash";
import { Pill, type Tone } from "@/components/pill";
import { Submit } from "@/components/submit";
import { getMe, notLeft, seesAll } from "@/lib/auth";
import { addMonths, fmtDate, fmtMonth, monthStart, todayBangkok } from "@/lib/dates";
import { baht, n2 } from "@/lib/fin";
import { markPaid, markRoundChecked, refreshRound } from "../actions";
import { FinHeader } from "../tabs";
import { CorrectionForm, type Fix } from "./correction";
import { MonthSelect, PrintRound } from "./month-select";

type One<T> = T | T[] | null;
const one = <T,>(x: One<T>): T | null => (Array.isArray(x) ? x[0] ?? null : x);
type LineRaw = {
  id: string; corrects_id: string | null; line_type: string; base_thb: number | null; share: number | null; amount: number; note: string | null;
  rule: One<{ method: string; value: number | null }>;
  work: One<{ id: string; title: string | null; date: string; qty: number; rate: number; type: One<{ id: string; name: string; unit: string; cycle: string }> }>;
  activity_part: string | null; activity: One<{ id: string; name: string; closed_month: string | null; team_pct: number; supervisor_pct: number }>;
  kase: One<{ id: string; student: One<{ codename: string }> }>;
  pl: One<{ payment: One<{ receipt: One<{ receipt_no: string; date: string }>; invoice: One<{ id: string; invoice_no: string | null }> }> }>;
};
type PayoutRaw = {
  id: string; recipient_type: string; pay_date: string; status: string; total: number; paid_date: string | null; paid_amount: number | null;
  note: string | null; staff: One<{ codename: string; leaving_date: string | null }>; partner: One<{ name: string }>; lines: LineRaw[];
};

const STATUS: Record<string, [string, Tone]> = { draft: ["Not checked", "yellow"], reviewed: ["Checked", "blue"], paid: ["Paid", "green"] };

// The corrections of a line, and the line behind a correction. Both can be in another round than the one on screen.
type FixRow = { id: string; corrects_id: string; amount: number; note: string | null; payout: One<{ pay_date: string; status: string }> };
type SourceRow = LineRaw & { payout: One<{ pay_date: string; staff: One<{ codename: string }>; partner: One<{ name: string }> }> };
type Links = { month: string; canFix: boolean; fixAt: string | null; form: React.ReactNode; fixes: Map<string, FixRow[]>; sources: Map<string, SourceRow> };
const signed = (n: number) => `${n < 0 ? "−" : "+"}฿${n2(Math.abs(n))}`;

const LINE = `id, corrects_id, line_type, base_thb, share, amount, note, rule:payout_rules(method, value),
        work:work_items(id, title, date, qty, rate, type:piece_types(id, name, unit, cycle)),
        activity_part, activity:activities(id, name, closed_month, team_pct, supervisor_pct),
        kase:cases(id, student:students(codename)),
        pl:payment_lines(payment:payments(receipt:receipts(receipt_no, date), invoice:invoices(id, invoice_no)))`;

// What a line is for, in words.
function lineName(l: LineRaw) {
  const work = one(l.work);
  return one(one(l.kase)?.student ?? null)?.codename
    ?? (work ? `${one(work.type)?.name ?? "Work"}${work.title ? `: ${work.title}` : ""}` : one(l.activity)?.name ?? l.note ?? "");
}

// A round due on or after the leaving date is not paid.
const forfeited = (p: PayoutRaw) => {
  const left = one(p.staff)?.leaving_date;
  return p.status !== "paid" && !!left && left <= p.pay_date;
};

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ m?: string; fix?: string; add?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const sp = await searchParams;
  const today = todayBangkok();

  const [{ data: scheds }, { data: ahead }] = await Promise.all([
    sb.from("payout_schedules").select("period_start, pay_date, partner_pay_date").eq("cycle", "next_month").order("period_start", { ascending: false }),
    sb.from("payouts").select("pay_date").gte("pay_date", today),
  ]);
  // Months up to now, and later ones that already have something in them (work logged for a later round).
  const later = new Set((ahead ?? []).map((p) => p.pay_date as string));
  const list = (scheds ?? []).filter((s) => s.period_start <= monthStart(today) || later.has(s.pay_date) || later.has(s.partner_pay_date));
  // Default: last month's money, which is checked this month.
  const want = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? `${sp.m}-01` : addMonths(today, -1);
  const sched = list.find((s) => s.period_start === want) ?? list[0];
  if (!sched) return <AppShell active="/financial"><FinHeader active="/financial/payouts" /><p>No pay dates are set up yet.</p></AppShell>;
  const teamDate = sched.pay_date as string;
  const partnerDate = (sched.partner_pay_date ?? sched.pay_date) as string;
  const period = sched.period_start as string;

  const { data, error } = await sb.from("payouts")
    .select(`id, recipient_type, pay_date, status, total, paid_date, paid_amount, note,
      staff:staff!payouts_staff_id_fkey(codename, leaving_date), partner:partners(name),
      lines:payout_lines(${LINE})`)
    .in("pay_date", [teamDate, partnerDate]).order("created_at");
  if (error) throw new Error(error.message);
  const payouts = (data ?? []) as unknown as PayoutRaw[];
  // Corrections of the lines on screen, and the lines that the corrections on screen belong to.
  const lines = payouts.flatMap((p) => p.lines);
  const srcIds = [...new Set(lines.flatMap((l) => l.corrects_id ?? []))];
  const rootIds = [...new Set([...lines.filter((l) => !l.corrects_id).map((l) => l.id), ...srcIds])];
  const [{ data: fixData }, { data: srcData }] = await Promise.all([
    rootIds.length ? sb.from("payout_lines").select("id, corrects_id, amount, note, payout:payouts(pay_date, status)").in("corrects_id", rootIds).order("created_at") : Promise.resolve({ data: [] }),
    srcIds.length ? sb.from("payout_lines").select(`${LINE}, payout:payouts(pay_date, staff:staff!payouts_staff_id_fkey(codename), partner:partners(name))`).in("id", srcIds) : Promise.resolve({ data: [] }),
  ]);
  const fixes = new Map<string, FixRow[]>();
  for (const f of (fixData ?? []) as unknown as FixRow[]) fixes.set(f.corrects_id, [...(fixes.get(f.corrects_id) ?? []), f]);
  const sources = new Map(((srcData ?? []) as unknown as SourceRow[]).map((x) => [x.id, x]));
  const canFix = me.role === "admin";
  const month = period.slice(0, 7);

  // The correction form, for a line on screen (?fix=) or for somebody who was left out (?add=1).
  let fix: Fix | null = null;
  let people: { value: string; label: string }[] = [];
  const target = canFix && sp.fix ? lines.find((l) => l.id === sp.fix) : undefined;
  if (target) {
    const po = payouts.find((p) => p.lines.includes(target))!;
    const who = one(po.staff)?.codename ?? one(po.partner)?.name ?? "";
    const open = target.line_type === "adjustment" && po.status === "draft";
    const root = target.corrects_id ? sources.get(target.corrects_id) : target;
    if (open && !target.corrects_id) {
      fix = { id: target.id, line: null, title: who, who, paid: 0, amount: Number(target.amount), reason: target.note ?? "", payDate: po.pay_date };
    } else if (root) {
      const own = fixes.get(root.id) ?? [];
      const mine = own.find((f) => one(f.payout)?.status === "draft"); // one is waiting already: change that one
      const { data: day } = mine ? { data: one(mine.payout)!.pay_date }
        : await sb.rpc("next_correction_date", { p_type: po.recipient_type, p_after: one(sources.get(root.id)?.payout ?? null)?.pay_date ?? po.pay_date });
      if (mine || po.status !== "draft") fix = {
        id: mine?.id ?? null, line: root.id, title: lineName(root), who, payDate: day as string | null, reason: mine?.note ?? "", amount: mine ? Number(mine.amount) : null,
        paid: Number(root.amount) + own.filter((f) => f !== mine).reduce((t, f) => t + Number(f.amount), 0),
      };
    }
  } else if (canFix && sp.add) {
    const [{ data: st }, { data: pa }] = await Promise.all([
      sb.from("staff").select("id, codename").eq("active", true).or(notLeft(today)).order("codename"),
      sb.from("partners").select("id, name").eq("active", true).order("name"),
    ]);
    people = [...(st ?? []).map((x) => ({ value: `staff:${x.id}`, label: x.codename as string })), ...(pa ?? []).map((x) => ({ value: `partner:${x.id}`, label: `Partner: ${x.name}` }))];
    fix = { id: null, line: null, title: "", who: "", paid: 0, amount: null, reason: "", payDate: null };
  }
  // The form opens under the line that was pressed; without a line it opens at the bottom, under the button.
  const form = fix && <CorrectionForm key={fix.id ?? fix.line ?? "add"} fix={fix} month={month} people={people} />;
  const links: Links = { month, canFix, fixes, sources, fixAt: fix && target ? target.id : null, form };
  const team = payouts.filter((p) => p.recipient_type === "staff" && p.pay_date === teamDate)
    .sort((a, b) => (one(a.staff)?.codename ?? "").localeCompare(one(b.staff)?.codename ?? ""));
  const partners = payouts.filter((p) => p.recipient_type === "partner" && p.pay_date === partnerDate);
  const all = [...team, ...partners].filter((p) => !forfeited(p));
  const step = !all.length ? 0 : all.every((p) => p.status === "paid") ? 3 : all.every((p) => p.status !== "draft") ? 2 : 1;
  const sum = (ps: PayoutRaw[]) => ps.filter((p) => !forfeited(p)).reduce((s, p) => s + Number(p.total), 0);

  return (
    <AppShell active="/financial">
      <FinHeader active="/financial/payouts" />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <MonthSelect value={month} options={list.map((s) => ({ value: s.period_start.slice(0, 7), label: fmtMonth(s.period_start) }))} />
        <span className="text-[13px] text-slate-500">The month is when the money came in. Check in <b>{fmtMonth(addMonths(period, 1))}</b> · team paid <b>{fmtDate(teamDate)}</b> · partners paid <b>{fmtDate(partnerDate)}</b></span>
      </div>

      <div className="no-print flex flex-wrap gap-2 text-[13px]">
        {["1. Worked out from money in", "2. Checked", "3. Paid"].map((s, i) => (
          <span key={s} className={`rounded-full px-3 py-1.5 ${step >= i + 1 ? "bg-navy font-semibold text-white" : "bg-slate-200 text-slate-700"}`}>{s}</span>
        ))}
      </div>

      <Group links={links} title={`Team · paid ${fmtDate(teamDate)}`} sub="5% of money in without VAT (or the service's own rate), split equally between the case's staff, plus work paid per piece (Work log), shares of activities and corrections of earlier rounds. All amounts are before WHT."
        total={sum(team)} payouts={team} period={period} kind="team" />
      <Group links={links} title={`Partners · paid ${fmtDate(partnerDate)}`} sub="Their % of the THB that came in, VAT included. Paid on the last day of the next month; in December, on 27 Dec."
        total={sum(partners)} payouts={partners} period={period} kind="partner" />

      <section className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <p className="flex-[1_1_420px] text-[13px] text-slate-500">
          Checking locks the amounts for this round. Money that comes in later goes to the next round. To change something after that, use Correct on its line: the difference goes to the next round. After you transfer, mark each person paid with the real date and amount.
        </p>
        <div className="flex flex-wrap gap-2">
          <form action={refreshRound}><input type="hidden" name="period" value={period} /><Submit variant="ghost">Work out again</Submit></form>
          <PrintRound />
          {canFix && <Link href={`/financial/payouts?m=${month}&add=1`} scroll={false} className={btn}>+ Add a correction</Link>}
          {all.some((p) => p.status === "draft") && period <= monthStart(today) && (
            <form action={markRoundChecked}>
              <input type="hidden" name="period" value={period} />
              <input type="hidden" name="dates" value={`${teamDate},${partnerDate}`} />
              <Submit>Mark round as checked</Submit>
            </form>
          )}
        </div>
      </section>
      {!links.fixAt && form}
    </AppShell>
  );
}

function Group({ links, title, sub, total, payouts, period, kind }:
  { links: Links; title: string; sub: string; total: number; payouts: PayoutRaw[]; period: string; kind: "team" | "partner" }) {
  // One person or partner, and one line, in parts: the table and the phone cards show the same.
  const head = (p: PayoutRaw) => {
    const who = kind === "team" ? one(p.staff)?.codename : one(p.partner)?.name;
    const no = forfeited(p);
    const st: [string, Tone] = no ? ["Not paid", "grey"] : STATUS[p.status];
    return {
      who, no, pdf: <Link href={`/financial/payouts/${p.id}`} className={`${btnSmall} no-print`}>Summary PDF</Link>,
      total: <span className={no ? "font-normal text-slate-500 line-through" : ""}>{baht(Number(p.total))}</span>,
      status: (
        <span className="flex flex-wrap items-center gap-2">
          <Pill tone={st[1]}>{st[0]}</Pill>
          {p.status === "paid" && <span className="text-xs text-slate-500">{fmtDate(p.paid_date)} · ฿{n2(Number(p.paid_amount ?? p.total))}</span>}
          {no && <span className="text-xs text-slate-500">Left on {fmtDate(one(p.staff)?.leaving_date)}</span>}
          {!no && Number(p.total) < 0 && <span className="text-xs font-medium text-amber-800">Below 0: make the correction smaller before checking</span>}
          {p.status === "reviewed" && !no && <PayForm payout={p} period={period} />}
        </span>
      ),
    };
  };
  const view = (p: PayoutRaw, l: LineRaw, who: string | undefined, no: boolean) => {
    const kase = one(l.kase);
    const pay = one(one(l.pl)?.payment ?? null);
    const inv = one(pay?.invoice ?? null);
    const rc = one(pay?.receipt ?? null);
    const rule = one(l.rule);
    const work = one(l.work);
    const wt = one(work?.type ?? null);
    const act = one(l.activity);
    const src = l.corrects_id ? links.sources.get(l.corrects_id) : undefined;
    const own = links.fixes.get(l.id) ?? [];
    const adjust = l.line_type === "adjustment";
    // Open: change the correction itself. Checked or paid: correct it in the next round.
    const fixLabel = !links.canFix || no ? null : p.status === "draft" ? (adjust ? "Edit" : null) : own.some((f) => one(f.payout)?.status === "draft") ? "Edit correction" : "Correct";
    const share = adjust ? "" : act ? (l.activity_part === "supervisor" ? `${Number(act.supervisor_pct)}%` : `${Number(act.team_pct)}% × ${fmtShare(l.share)}`) : work ? (Number(l.share) < 1 ? `split ${fmtShare(l.share)}` : "all") : kind === "team"
      ? rule?.method === "percent" ? `${Number(rule.value)}% × ${fmtShare(l.share)}` : `fixed × ${fmtShare(l.share)}`
      : `${round(Number(l.share ?? 0) * 100)}%`;
    return {
      share, base: l.base_thb != null ? `฿${n2(Number(l.base_thb))}` : "", amount: adjust ? signed(Number(l.amount)) : `฿${n2(Number(l.amount))}`,
      name: <>{kase ? <Link href={`/cases/${kase.id}`} className="text-navy hover:underline">{one(kase.student)?.codename}</Link>
        : work && wt ? <Link href={`/work-log?t=${wt.id}&p=${work.date}`} className="text-navy hover:underline">{wt.name}{work.title ? `: ${work.title}` : ""}</Link>
        : act ? <Link href={`/activities/${act.id}`} className="text-navy hover:underline">{act.name}</Link>
        : adjust ? <><b className="font-medium">Correction{src ? `: ${lineName(src)}` : ""}</b><div className="max-w-96 text-[13px] text-slate-500">{l.note}</div></> : l.note}
        {own.map((f) => <div key={f.id} className="text-[13px] text-slate-500">Corrected {signed(Number(f.amount))} in the round paid {fmtDate(one(f.payout)?.pay_date)}</div>)}</>,
      source: inv ? <Link href={`/financial/invoices/${inv.id}`} className="hover:underline">{inv.invoice_no}</Link> : rc ? <Link href={`/financial/money-in?m=${rc.date.slice(0, 7)}`} className="hover:underline">{rc.receipt_no}</Link> : act ? `${l.activity_part === "supervisor" ? "Supervisor, of what is left" : "Team, of the profit"} · closed in ${fmtMonth(act.closed_month)}` : work && wt ? `${fmtDate(work.date)} · ${work.qty} × ฿${n2(Number(work.rate))}` : src ? `Round paid ${fmtDate(one(src.payout)?.pay_date)}: ฿${n2(Number(src.amount))}` : l.line_type === "commission" ? "Stage" : "",
      button: fixLabel && <Link href={`/financial/payouts?m=${links.month}&fix=${l.id}`} scroll={false} aria-label={`${fixLabel}: ${who}, ${lineName(l)}`} className={`no-print ${btnSmall}`}>{fixLabel}</Link>,
    };
  };
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-[13px] text-slate-500">{sub}</p>
        </div>
        <span className="text-base font-semibold">{baht(total)}</span>
      </div>
      {payouts.length === 0 ? <p className="px-5 pb-5 text-sm text-slate-500">Nothing in this round.</p> : (
        <>
          {/* On a phone: one block for each person, one line for each amount. */}
          <div className="md:hidden print:hidden">
            {payouts.map((p) => {
              const h = head(p);
              return (
                <div key={p.id} className="border-t border-slate-200">
                  <div className="flex flex-col gap-2 bg-slate-50 px-4 py-3 text-sm">
                    <span className="flex justify-between gap-3 font-semibold"><span>{h.who}</span>{h.total}</span>
                    <span className="flex flex-wrap items-center justify-between gap-2">{h.status}{h.pdf}</span>
                  </div>
                  {p.lines.map((l) => {
                    const v = view(p, l, h.who, h.no);
                    const sub = [v.source, v.base && `${kind === "team" ? "worked out on" : "THB in"} ${v.base}`, v.share].filter(Boolean);
                    return (
                      <div key={l.id} className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-sm">
                        <span className="flex justify-between gap-3"><span className="min-w-0 break-words">{v.name}
                          <span className="block text-[13px] text-slate-500">{sub.map((x, i) => <Fragment key={i}>{i ? " · " : ""}{x}</Fragment>)}</span></span><span className="whitespace-nowrap">{v.amount}</span></span>
                        {v.button && <span>{v.button}</span>}
                        {links.fixAt === l.id && links.form}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="relative hidden overflow-x-auto md:block print:block">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs tracking-wide text-slate-500 uppercase">
                  <th className={th}>{kind === "team" ? "Person" : "Partner"} · {kind === "team" ? "student or work" : "student"}</th>
                  <th className={th}>{kind === "team" ? "Invoice or work" : "Invoice"}</th>
                  <th className={`${th} text-right`}>{kind === "team" ? "Worked out on" : "THB in"}</th>
                  <th className={`${th} text-right`}>Share</th>
                  <th className={`${th} text-right`}>Amount</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => {
                  const h = head(p);
                  return [
                    <tr key={p.id} className="bg-slate-50">
                      {/* The summary is one page to save as PDF and send to this person or partner. */}
                      <td className={`${td} font-semibold`}>{h.who} <span className="ml-2">{h.pdf}</span></td>
                      <td className={`${td} text-slate-500`}>{p.lines.length} {p.lines.length === 1 ? "line" : "lines"}</td>
                      <td className={td} /><td className={td} />
                      <td className={`${td} text-right font-semibold whitespace-nowrap`}>{h.total}</td>
                      <td className={td}>{h.status}</td>
                    </tr>,
                    ...p.lines.map((l) => {
                      const v = view(p, l, h.who, h.no);
                      return (
                        <Fragment key={l.id}>
                          <tr className={links.fixAt === l.id ? "bg-navy-50" : ""}>
                            <td className={`${td} pl-8`}>{v.name}</td>
                            <td className={`${td} text-slate-600`}>{v.source}</td>
                            <td className={`${td} text-right text-slate-600`}>{v.base}</td>
                            <td className={`${td} text-right whitespace-nowrap text-slate-600`}>{v.share}</td>
                            <td className={`${td} text-right whitespace-nowrap`}>{v.amount}</td>
                            <td className={td}>{v.button}</td>
                          </tr>
                          {links.fixAt === l.id && <tr><td colSpan={6} className="border-b border-slate-100 bg-slate-50 px-4 py-3">{links.form}</td></tr>}
                        </Fragment>
                      );
                    }),
                  ];
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

const th = "border-b border-slate-200 px-4 py-2.5 font-semibold";
const td = "border-b border-slate-100 px-4 py-2";
const round = (n: number) => Math.round(n * 100) / 100;
function fmtShare(s: number | null) {
  const n = s ? Math.round(1 / Number(s)) : 1;
  return `1/${n}`;
}

function PayForm({ payout, period }: { payout: PayoutRaw; period: string }) {
  return (
    <details className="no-print relative">
      <summary className={btnSmall}>Mark as paid</summary>
      <form action={markPaid} className="absolute left-0 z-10 mt-1 flex w-72 md:right-0 md:left-auto flex-col gap-2.5 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
        <input type="hidden" name="payout_id" value={payout.id} />
        <input type="hidden" name="period" value={period} />
        <Field label="Date transferred"><DatePick name="paid_date" defaultValue={payout.pay_date} label="Date transferred" /></Field>
        <Field label="Amount transferred (THB)">
          <input name="paid_amount" defaultValue={n2(Number(payout.total))} inputMode="decimal" className={`${inputCls} text-right`} />
        </Field>
        <Field label="Note (optional)"><input name="note" className={inputCls} /></Field>
        <div className={formEnd}><Submit>Save as paid</Submit></div>
      </form>
    </details>
  );
}
