import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { DeleteButton } from "@/components/delete-button";
import { Flash } from "@/components/flash";
import { getMe, seesAll } from "@/lib/auth";
import { addDays, addMonths, fmtDate, fmtMonth, monthStart, todayBangkok } from "@/lib/dates";
import { n2, round2 } from "@/lib/fin";
import { FinHeader } from "../tabs";
import { deleteReceipt } from "./actions";
import { type Kind, kindName, KINDS, WAITING } from "./kinds";
import { ReceiptMonth } from "./month-select";
import { type ActivityOption, type CaseOption, type EditReceipt, type InvoiceOption, ReceiptForm } from "./receipt-form";

type PartRow = {
  part: number; kind: Kind; case_id: string | null; activity_id: string | null; what: string | null; activity: { id: string; name: string; closed_month: string | null } | null; invoice_id: string | null; received_thb: number; wht_thb: number; revenue_ex_vat: number;
  invoice: { id: string; invoice_no: string | null } | null; payment_lines: { receivable_id: string; amount: number }[];
  kase: { id: string; student: { codename: string } | null } | null;
};
type ReceiptRow = { id: string; receipt_no: string; date: string; payer: string; amount_thb: number; wht_thb: number; parts: PartRow[] };
type InvoiceRow = {
  id: string; invoice_no: string | null; status: string; currency: string; wht_pct: number; bill_to_name: string;
  invoice_lines: { receivable_id: string; amount: number; created_at: string; rv: { kase: { student: { codename: string } | null } | null; payment_lines: { amount: number }[] } | null }[];
};
type CaseRow = {
  id: string; intake: string | null; overall_status: string; student: { codename: string; firstname: string | null; lastname: string | null } | null;
  receivables: { type: string; status: string; amount: number; currency: string }[];
};

const INV = `id, invoice_no, status, currency, wht_pct, bill_to_name, invoice_lines(receivable_id, amount, created_at,
  rv:receivables(kase:cases(student:students(codename)), payment_lines(amount)))`;
const tile = "flex min-w-0 flex-col gap-1 rounded-xl border border-slate-200 bg-white px-[18px] py-4";
const th = "border-b border-slate-200 px-4 py-2.5 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase";
const td = "border-b border-slate-100 px-4 py-3 align-top";
const gross = (p: PartRow) => Number(p.received_thb) + Number(p.wht_thb);
const waiting = (p: PartRow) => p.kind === "visa" && !p.case_id;

// Every receipt / tax invoice, whatever the money is for.
export default async function MoneyInPage({ searchParams }: { searchParams: Promise<{ m?: string; edit?: string; invoice?: string; case?: string; activity?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const sp = await searchParams;
  const admin = me.role === "admin";
  const today = todayBangkok();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? "") ? `${sp.m}-01` : monthStart(today);
  const end = addDays(addMonths(month, 1), -1);

  const [recRes, lockRes, oldRes, numRes, invRes, caseRes, usualRes, schedRes, termRes, actRes, doneRes] = await Promise.all([
    sb.from("receipts").select(`id, receipt_no, date, payer, amount_thb, wht_thb,
      parts:payments(part, kind, case_id, activity_id, what, activity:activities(id, name, closed_month), invoice_id, received_thb, wht_thb, revenue_ex_vat, invoice:invoices(id, invoice_no), kase:cases(id, student:students(codename)), payment_lines(receivable_id, amount))`)
      .gte("date", month).lte("date", end).order("receipt_no", { ascending: false }),
    sb.rpc("locked_receipts", { p_from: month, p_to: end }),
    // Money recorded before this page existed has no receipt number.
    sb.from("payments").select("received_thb, wht_thb").is("receipt_id", null).gte("received_date", month).lte("received_date", end),
    sb.from("receipts").select("receipt_no, date").gte("date", addMonths(monthStart(today), -18)).order("date", { ascending: false }),
    sb.from("invoices").select(INV).in("status", ["issued", "partially_paid"]).order("invoice_no"),
    sb.from("cases").select(`id, intake, overall_status, category:categories!inner(name_en), student:students(codename, firstname, lastname), receivables(type, status, amount, currency)`)
      .eq("category.name_en", "Visa").neq("overall_status", "fail").or("visa_fee.is.null,visa_fee.eq.charged").order("created_at", { ascending: false }),
    sb.from("payments").select("kind, received_thb, wht_thb").in("kind", ["visa", "career_test"]).order("received_date", { ascending: false }).limit(50),
    sb.from("payout_schedules").select("period_start, pay_date").eq("cycle", "next_month").order("period_start"),
    // The usual visa fee, from Admin, Schools & rates.
    sb.from("income_terms").select("amount, product:products!inner(active, category:categories!inner(name_en))").eq("product.category.name_en", "Visa").eq("product.active", true)
      .eq("type", "service_fee").eq("currency", "THB").order("seq").limit(1),
    sb.from("activities").select("id, name, selling_price, type:activity_types(name), payments(received_thb, wht_thb)").is("closed_month", null).order("created_at", { ascending: false }),
    // Rounds already checked or paid: money that comes in now goes into the next one (open_pay_date in the database).
    sb.from("payouts").select("pay_date").eq("recipient_type", "staff").neq("status", "draft"),
  ]);
  for (const r of [recRes, lockRes, oldRes, numRes, invRes, caseRes, usualRes, schedRes, termRes, actRes, doneRes]) if (r.error) throw new Error(r.error.message);
  const receipts = ((recRes.data ?? []) as unknown as ReceiptRow[]).map((r) => ({ ...r, parts: [...r.parts].sort((a, b) => a.part - b.part) }));
  const locked = new Set((lockRes.data ?? []) as string[]);
  const here = `/financial/money-in?m=${month.slice(0, 7)}`;
  const editing = admin ? receipts.find((r) => r.id === sp.edit) : undefined;

  // The invoices of the receipt being edited stay in the list, with this receipt's own money put back on them.
  const own = new Map<string, number>();
  for (const p of editing?.parts ?? []) for (const l of p.payment_lines) own.set(l.receivable_id, (own.get(l.receivable_id) ?? 0) + Number(l.amount));
  const listed = (invRes.data ?? []) as unknown as InvoiceRow[];
  const extra = (editing?.parts ?? []).map((p) => p.invoice_id).filter((id): id is string => !!id && !listed.some((i) => i.id === id));
  const moreRes = extra.length ? await sb.from("invoices").select(INV).in("id", extra) : { data: [], error: null };
  if (moreRes.error) throw new Error(moreRes.error.message);
  const invoices: InvoiceOption[] = [...listed, ...((moreRes.data ?? []) as unknown as InvoiceRow[])].map((i) => ({
    id: i.id, no: i.invoice_no ?? "", payer: i.bill_to_name, currency: i.currency, whtPct: Number(i.wht_pct),
    lines: [...i.invoice_lines].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((l) => ({
      id: l.receivable_id, student: l.rv?.kase?.student?.codename ?? "",
      left: round2(Number(l.amount) - (l.rv?.payment_lines ?? []).reduce((a, x) => a + Number(x.amount), 0) + (own.get(l.receivable_id) ?? 0)),
    })).filter((l) => l.left > 0),
  })).filter((i) => i.lines.length);
  const cases: CaseOption[] = ((caseRes.data ?? []) as unknown as CaseRow[]).map((c) => {
    const fee = c.receivables.find((r) => r.type === "service_fee" && r.status === "expected" && r.currency === "THB" && Number(r.amount) > 0);
    return {
      id: c.id, label: `${c.student?.codename ?? "?"} · Visa${c.intake ? ` · ${fmtMonth(c.intake)}` : ""}`,
      payer: [c.student?.firstname, c.student?.lastname].filter(Boolean).join(" "), fee: fee ? Number(fee.amount) : null,
    };
  });
  // What is left of the selling price fills in the amount.
  const activities: ActivityOption[] = ((actRes.data ?? []) as unknown as { id: string; name: string; selling_price: number | null; type: { name: string } | null; payments: { received_thb: number; wht_thb: number }[] }[]).map((a) => ({
    id: a.id, label: `${a.name} · ${a.type?.name ?? ""}`,
    left: a.selling_price ? Math.max(0, round2(Number(a.selling_price) - a.payments.reduce((x, p) => x + Number(p.received_thb) + Number(p.wht_thb), 0))) : null,
  }));
  const done = new Set((doneRes.data ?? []).map((p) => p.pay_date as string));
  const usual: Partial<Record<Kind, number>> = termRes.data?.[0]?.amount ? { visa: Number(termRes.data[0].amount) } : {};
  for (const p of (usualRes.data ?? []) as { kind: Kind; received_thb: number; wht_thb: number }[]) usual[p.kind] ??= round2(Number(p.received_thb) + Number(p.wht_thb));

  const last: Record<string, number> = {};
  for (const r of numRes.data ?? []) { const m = r.receipt_no.slice(2, 8), n = Number(r.receipt_no.slice(-3)); last[m] = Math.max(last[m] ?? 0, n); }
  const have = new Set(receipts.map((r) => Number(r.receipt_no.slice(-3))));
  const missing: string[] = [];
  for (let n = 1; n < Math.max(0, ...have); n++) if (!have.has(n)) missing.push(`T1${month.slice(0, 7).replace("-", "")}${String(n).padStart(3, "0")}`);

  const parts = receipts.flatMap((r) => r.parts);
  const total = receipts.reduce((a, r) => a + Number(r.amount_thb), 0);
  const net = parts.reduce((a, p) => a + Number(p.revenue_ex_vat), 0);
  const waits = receipts.filter((r) => r.parts.some(waiting)).length;
  const old = oldRes.data ?? [];
  const months = [...new Set([month, monthStart(today), ...(numRes.data ?? []).map((r) => monthStart(r.date))])].sort().reverse();
  const what = (p: PartRow) => {
    if (p.kind === "commission") return p.invoice && <Link href={`/financial/invoices/${p.invoice.id}`} className="text-navy hover:underline">{p.invoice.invoice_no}</Link>;
    if (p.kind === "visa") return p.kase ? <Link href={`/cases/${p.kase.id}`} className="text-navy hover:underline">{p.kase.student?.codename}</Link> : <span className="text-amber-800">{WAITING}</span>;
    if (p.activity) return <><Link href={`/activities/${p.activity.id}`} className="text-navy hover:underline">{p.activity.name}</Link>{p.invoice && <> · <Link href={`/financial/invoices/${p.invoice.id}`} className="text-navy hover:underline">{p.invoice.invoice_no}</Link></>}</>;
    return p.kind === "activity" ? <>{p.what}<span className="block text-amber-800">Not linked to an activity yet</span></> : p.what;
  };
  const form: EditReceipt | undefined = editing && {
    id: editing.id, no: editing.receipt_no, date: editing.date, payer: editing.payer, amount: Number(editing.amount_thb), wht: Number(editing.wht_thb), locked: locked.has(editing.id), closed: editing.parts.find((p) => p.activity?.closed_month)?.activity?.name ?? null,
    parts: editing.parts.map((p) => ({ kind: p.kind, amount: round2(gross(p)), invoiceId: p.invoice_id, caseId: p.case_id, activityId: p.activity_id, what: p.what, lines: p.payment_lines.map((l) => ({ id: l.receivable_id, amount: Number(l.amount) })) })),
  };

  return (
    <AppShell active="/financial">
      <FinHeader active="/financial/money-in" />
      <p className="-mt-3 text-sm text-slate-500">One place for every receipt / tax invoice. Choose what the money is for first: the payer and the amount are filled in, and you only check them.</p>
      <Flash ok={sp.ok} err={sp.err} />

      {admin && (
        <section id="form" className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">{editing ? `Edit ${editing.receipt_no}` : "Add money in"}</h2>
          <ReceiptForm key={editing?.id ?? `new${sp.invoice ?? ""}${sp.case ?? ""}${sp.activity ?? ""}${numRes.data?.length}`} invoices={invoices} cases={cases} activities={activities} usual={usual} last={last} schedules={(schedRes.data ?? []).map((s) => ({ ...s, done: done.has(s.pay_date) }))}
            today={today} start={sp.invoice} startCase={sp.case} startActivity={sp.activity} edit={form} cancelHref={here} />
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReceiptMonth value={month.slice(0, 7)} options={months.map((m) => ({ value: m.slice(0, 7), label: fmtMonth(m) }))} />
        <span className="text-[13px] text-slate-500">The month is the receipt date.</span>
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className={tile}><span className="text-[13px] text-slate-500">Receipts</span><span className="text-2xl font-semibold text-slate-900">{receipts.length}</span><span className="text-[13px] text-slate-500">Compare with the old website at month end</span></div>
        <div className={tile}><span className="text-[13px] text-slate-500">Total incl. VAT</span><span className="text-2xl font-semibold text-slate-900">฿{n2(total)}</span><span className="text-[13px] text-slate-500">฿{n2(net)} without VAT</span></div>
        <div className={tile}><span className="text-[13px] text-slate-500">Missing numbers</span><span className={`text-2xl font-semibold ${missing.length ? "text-amber-800" : "text-slate-900"}`}>{missing.length}</span><span className="text-[13px] break-words text-slate-500">{missing.length ? missing.slice(0, 3).join(", ") + (missing.length > 3 ? "..." : "") : "None"}</span></div>
        <div className={tile}><span className="text-[13px] text-slate-500">Waiting for a case</span><span className={`text-2xl font-semibold ${waits ? "text-amber-800" : "text-slate-900"}`}>{waits}</span><span className="text-[13px] text-slate-500">Income counts, commission does not yet</span></div>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section className="min-w-0 flex-[999_1_600px] rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm sm:min-w-[640px]">
              <thead><tr><th className={th}>Receipt</th><th className={`${th} hidden sm:table-cell`}>Payer</th><th className={th}>For</th><th className={`${th} text-right`}>Incl. VAT</th><th className={`${th} hidden sm:table-cell`} /></tr></thead>
              <tbody>
                {receipts.map((r) => {
                  const buttons = admin && (
                    <span className="inline-flex flex-wrap items-center gap-1.5 sm:justify-end">
                      <Link href={`${here}&edit=${r.id}#form`} data-edit aria-label={`Edit ${r.receipt_no}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-navy hover:border-navy">Edit</Link>
                      {locked.has(r.id) ? <span className="text-xs text-slate-500">Round checked</span> : r.parts.some((p) => p.activity?.closed_month) ? <span className="text-xs text-slate-500">Activity closed</span> : <DeleteButton action={deleteReceipt} fields={{ id: r.id, m: month.slice(0, 7) }} question="Delete this?" />}
                    </span>
                  );
                  return (
                    <tr key={r.id} className={editing?.id === r.id ? "bg-navy-50" : ""}>
                      <td className={`${td} sm:whitespace-nowrap`}>{r.receipt_no}<span className="block text-[13px] text-slate-500">{fmtDate(r.date)}</span>
                        <span className="block text-[13px] break-words text-slate-600 sm:hidden">{r.payer}</span><span className="mt-2 block sm:hidden">{buttons}</span></td>
                      <td className={`${td} hidden max-w-56 break-words sm:table-cell`}>{r.payer}</td>
                      <td className={`${td} max-w-64 break-words`}>
                        {r.parts.map((p) => (
                          <div key={p.part}>{kindName(p.kind)}{r.parts.length > 1 && <span className="text-[13px] text-slate-500"> ฿{n2(gross(p))}</span>}<span className="block text-[13px] text-slate-500">{what(p)}</span></div>
                        ))}
                      </td>
                      <td className={`${td} text-right whitespace-nowrap`}>฿{n2(Number(r.amount_thb))}{Number(r.wht_thb) > 0 && <span className="block text-[13px] text-slate-500">WHT ฿{n2(Number(r.wht_thb))}</span>}</td>
                      <td className={`${td} hidden text-right sm:table-cell`}>{buttons}</td>
                    </tr>
                  );
                })}
                {!receipts.length && <tr><td colSpan={5} className={`${td} text-slate-500`}>No receipts in {fmtMonth(month)} yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3.5 text-[13px] text-slate-500">
            {admin && "Edit opens the receipt in the form above. Once its commission is checked, only the number and the payer can change."}
            {old.length > 0 && <span className="block">Not in this list: {old.length} {old.length === 1 ? "payment" : "payments"} recorded on invoices before this page, ฿{n2(old.reduce((a, p) => a + Number(p.received_thb) + Number(p.wht_thb), 0))} in all.</span>}
          </p>
        </section>
        <section className="min-w-0 flex-[1_1_260px] rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-1.5 text-base font-semibold text-slate-900">By kind, incl. VAT</h2>
          {KINDS.map((k) => (
            <div key={k.id} className="flex justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-0"><span>{k.name}</span><span>฿{n2(parts.filter((p) => p.kind === k.id).reduce((a, p) => a + gross(p), 0))}</span></div>
          ))}
        </section>
      </div>
    </AppShell>
  );
}
