import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { DeleteButton } from "@/components/delete-button";
import { Flash } from "@/components/flash";
import { getMe, seesAll } from "@/lib/auth";
import { fmtDate, todayBangkok } from "@/lib/dates";
import { n2 } from "@/lib/fin";
import { FinHeader } from "../tabs";
import { deleteBill } from "./actions";
import { type Bill, BillForm } from "./bill-form";

type Row = {
  id: string; supplier: string; bill_no: string; paid_on: string; currency: string; total: number; paid_thb: number; no_tax: boolean; pp36_thb: number | null; pnd54_thb: number | null; tax_known: boolean;
  lines: { seq: number; label: string; amount: number; activity: { id: string; name: string; closed_month: string | null } }[];
};

const th = "border-b border-slate-200 px-4 py-2.5 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase";
const td = "border-b border-slate-100 px-4 py-3 align-top";

// Bills of foreign suppliers. The costs go to the activities by themselves.
export default async function BillsPage({ searchParams }: { searchParams: Promise<{ edit?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const sp = await searchParams;
  const admin = me.role === "admin";
  const [billRes, actRes] = await Promise.all([
    sb.from("supplier_bills").select(`id, supplier, bill_no, paid_on, currency, total, paid_thb, no_tax, pp36_thb, pnd54_thb, tax_known,
      lines:supplier_bill_lines(seq, label, amount, activity:activities(id, name, closed_month))`).order("paid_on", { ascending: false }).order("created_at", { ascending: false }),
    sb.from("activities").select("id, name").is("closed_month", null).order("created_at", { ascending: false }),
  ]);
  for (const r of [billRes, actRes]) if (r.error) throw new Error(r.error.message);
  const bills = ((billRes.data ?? []) as unknown as Row[]).map((b) => ({ ...b, lines: [...b.lines].sort((x, y) => x.seq - y.seq), closed: b.lines.find((l) => l.activity.closed_month)?.activity.name }));
  const editing = admin ? bills.find((b) => b.id === sp.edit && !b.closed) : undefined;
  const form: Bill | undefined = editing && {
    id: editing.id, supplier: editing.supplier, no: editing.bill_no, paidOn: editing.paid_on, currency: editing.currency, total: Number(editing.total), thb: Number(editing.paid_thb), noTax: editing.no_tax,
    pp36: editing.pp36_thb === null ? null : Number(editing.pp36_thb), pnd54: editing.pnd54_thb === null ? null : Number(editing.pnd54_thb),
    lines: editing.lines.map((l) => ({ label: l.label, activity: l.activity.id, amount: Number(l.amount) })),
  };
  // Each supplier once, with the currency of its latest bill.
  const suppliers = bills.filter((b, i) => bills.findIndex((x) => x.supplier === b.supplier) === i).map((b) => ({ name: b.supplier, currency: b.currency }));
  const activities = (actRes.data ?? []) as { id: string; name: string }[];

  return (
    <AppShell active="/financial">
      <FinHeader active="/financial/bills" />
      <p className="-mt-3 text-sm text-slate-500">Bills from suppliers abroad, in any foreign currency. One bill can cover many activities, and the tax is shared between them for you. Other costs are typed on the activity.</p>
      <Flash ok={sp.ok} err={sp.err} />
      {admin && (activities.length ? (
        <BillForm key={editing?.id ?? `new${bills.length}`} bill={form} activities={activities} suppliers={suppliers} today={todayBangkok()} />
      ) : <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No activity is open. <Link href="/activities/new" className="text-navy underline">Add the activity</Link> first, then its bill.</p>)}

      <section className="rounded-xl border border-slate-200 bg-white">
        <h2 className="px-5 pt-4 pb-2 text-base font-semibold text-slate-900">Saved bills</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm sm:min-w-[720px]">
            <thead><tr><th className={th}>Bill</th><th className={`${th} hidden sm:table-cell`}>Activities</th><th className={`${th} hidden text-right sm:table-cell`}>Bill total</th><th className={`${th} text-right`}>Total cost</th><th className={`${th} hidden sm:table-cell`} /></tr></thead>
            <tbody>
              {bills.map((b) => {
                const acts = [...new Map(b.lines.map((l) => [l.activity.id, l.activity.name]))];
                const links = acts.map(([id, name]) => <Link key={id} href={`/activities/${id}`} className="block text-navy hover:underline">{name}</Link>);
                const buttons = admin && (b.closed ? <span className="text-xs text-slate-500">Locked: {b.closed} is closed. Reopen it first.</span> : (
                  <span className="inline-flex flex-wrap items-center gap-1.5 sm:justify-end">
                    <Link href={`/financial/bills?edit=${b.id}#form`} data-edit aria-label={`Edit bill ${b.bill_no}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-navy hover:border-navy">Edit</Link>
                    <DeleteButton action={deleteBill} fields={{ id: b.id }} question="Delete this?" />
                  </span>
                ));
                return (
                  <tr key={b.id} className={editing?.id === b.id ? "bg-navy-50" : ""}>
                    <td className={`${td} break-words`}>{b.supplier}<span className="block text-[13px] text-slate-500">{b.bill_no} · paid {fmtDate(b.paid_on)}</span>
                      <span className="mt-1 block text-[13px] sm:hidden">{links}</span><span className="mt-2 block sm:hidden">{buttons}</span></td>
                    <td className={`${td} hidden max-w-72 break-words sm:table-cell`}>{links}</td>
                    <td className={`${td} hidden text-right whitespace-nowrap sm:table-cell`}>{b.currency} {n2(Number(b.total))}</td>
                    <td className={`${td} text-right whitespace-nowrap`}>฿{n2(Number(b.paid_thb) + Number(b.pp36_thb ?? 0) + Number(b.pnd54_thb ?? 0))}
                      {b.no_tax ? <span className="block text-[13px] text-slate-500">No tax</span> : !b.tax_known && <span className="block text-[13px] text-amber-800">Tax not in yet</span>}</td>
                    <td className={`${td} hidden text-right sm:table-cell`}>{buttons}</td>
                  </tr>
                );
              })}
              {!bills.length && <tr><td colSpan={5} className={`${td} text-slate-500`}>No bills yet.</td></tr>}
            </tbody>
          </table>
        </div>
        {admin && <p className="px-5 py-3.5 text-[13px] text-slate-500">Edit opens the bill in the form above. Deleting a bill also takes its costs off the activities.</p>}
      </section>
    </AppShell>
  );
}
