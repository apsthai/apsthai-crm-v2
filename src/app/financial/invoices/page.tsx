import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Flash } from "@/components/flash";
import { getMe, seesAll } from "@/lib/auth";
import { daysBetween, fmtDate, todayBangkok } from "@/lib/dates";
import { money, STATUS_LOOK } from "@/lib/fin";
import { Pill, type Tone } from "@/components/pill";
import { FinHeader } from "../tabs";

const TABS = [
  ["waiting", "Waiting", ["issued", "partially_paid"]],
  ["paid", "Paid", ["paid"]],
  ["draft", "Drafts", ["draft"]],
  ["cancelled", "Cancelled", ["cancelled"]],
] as const;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const sp = await searchParams;
  const tab = TABS.find((t) => t[0] === sp.tab) ?? TABS[0];
  const today = todayBangkok();

  const { data, error } = await sb.from("invoices")
    .select("id, invoice_no, date, bill_to_name, currency, total, status, invoice_lines(id)")
    .order("date", { ascending: false }).order("invoice_no", { ascending: false });
  if (error) throw new Error(error.message);
  const all = data ?? [];
  const count = (st: readonly string[]) => all.filter((i) => st.includes(i.status)).length;
  const rows = all.filter((i) => (tab[2] as readonly string[]).includes(i.status));

  const list = rows.map((i) => {
    const n = (i.invoice_lines ?? []).length;
    const late = (i.status === "issued" || i.status === "partially_paid") && daysBetween(i.date, today) > 30;
    const look: [string, Tone] = late ? ["Over 30 days", "red"] : STATUS_LOOK[i.status];
    return {
      id: i.id, no: i.invoice_no ?? "Draft", sub: `${fmtDate(i.date)} · ${n} ${n === 1 ? "student" : "students"}`, to: i.bill_to_name, total: money(Number(i.total ?? 0), i.currency),
      status: <><Pill tone={look[1]}>{look[0]}</Pill>{late && i.status === "partially_paid" && <span className="ml-1 text-xs text-slate-500">part paid</span>}</>,
    };
  });

  return (
    <AppShell active="/financial">
      <FinHeader active="/financial/invoices" />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Invoices</h2>
          <nav className="flex flex-wrap gap-1 rounded-lg bg-slate-200 p-1 text-sm" aria-label="Invoice status">
            {TABS.map(([key, label, st]) => (
              <Link key={key} href={`/financial/invoices?tab=${key}`}
                className={key === tab[0] ? "rounded-md bg-white px-3 py-1.5 font-semibold text-slate-900 shadow-sm" : "rounded-md px-3 py-1.5 text-slate-600 hover:text-slate-900"}>
                {label} {count(st)}
              </Link>
            ))}
          </nav>
        </div>
        {/* On a phone: one card for each invoice. */}
        <div className="border-t border-slate-200 md:hidden">
          {list.length === 0 && <p className="px-5 py-3 text-sm text-slate-500">No invoices here.</p>}
          {list.map((i) => (
            <Link key={i.id} href={`/financial/invoices/${i.id}`} className="flex flex-col gap-1 border-b border-slate-100 px-5 py-3 text-sm last:border-0">
              <span className="flex justify-between gap-3"><span className="font-medium text-navy">{i.no}</span><span className="font-medium whitespace-nowrap">{i.total}</span></span>
              <span className="break-words">{i.to}</span>
              <span className="flex flex-wrap items-center justify-between gap-2"><span className="text-[13px] text-slate-500">{i.sub}</span><span>{i.status}</span></span>
            </Link>
          ))}
        </div>
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full min-w-[620px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs tracking-wide text-slate-500 uppercase">
                <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">Invoice</th>
                <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">Billed to</th>
                <th className="border-b border-slate-200 px-4 py-2.5 text-right font-semibold">Total</th>
                <th className="border-b border-slate-200 px-4 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={4} className="px-4 py-3 text-slate-500">No invoices here.</td></tr>}
              {list.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <td className="border-b border-slate-100 px-4 py-2.5">
                    <Link href={`/financial/invoices/${i.id}`} className="font-medium text-navy hover:underline">{i.no}</Link>
                    <div className="text-xs text-slate-500">{i.sub}</div>
                  </td>
                  <td className="border-b border-slate-100 px-4 py-2.5">{i.to}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5 text-right whitespace-nowrap">{i.total}</td>
                  <td className="border-b border-slate-100 px-4 py-2.5">{i.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
