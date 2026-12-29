import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { Card } from "@/components/app-shell";
import { fmtDate, fmtMonth } from "@/lib/dates";
import { n2 } from "@/lib/fin";
import { fmtTHB } from "@/lib/money";

type Row = { receipt_no: string | null; date: string; amount: number; without_vat: number; pay_date: string | null; paid: boolean | null };
export type Visa = { rows: Row[]; price: number | null; team: number | null };

// The money of a visa case: what came in, the usual fee (Schools & rates) and what the team gets (Team commission).
export async function loadVisa(sb: SupabaseClient, caseId: string, categoryId: string, intake: string): Promise<Visa> {
  const [money, term, rule] = await Promise.all([
    sb.rpc("visa_money", { p_case: caseId }),
    sb.from("income_terms").select("amount, product:products!inner(category_id, active)").eq("product.category_id", categoryId).eq("product.active", true)
      .eq("type", "service_fee").eq("currency", "THB").order("seq").limit(1),
    sb.from("payout_rules").select("value").eq("category_id", categoryId).eq("revenue_type", "service_fee").eq("method", "fixed_per_case")
      .lte("effective_intake", intake).order("effective_intake", { ascending: false }).limit(1),
  ]);
  for (const r of [money, term, rule]) if (r.error) throw new Error(r.error.message);
  const price = term.data?.[0]?.amount, team = rule.data?.[0]?.value;
  return { rows: (money.data ?? []) as Row[], price: price == null ? null : Number(price), team: team == null ? null : Number(team) };
}

const cell = "border-b border-slate-100 py-2.5 pr-3 whitespace-nowrap";
const head = "border-b border-slate-200 py-2 pr-3 text-xs font-semibold tracking-wide text-slate-500 uppercase";

export function VisaMoney({ rows, caseId, isAdmin }: { rows: Row[]; caseId: string; isAdmin: boolean }) {
  return (
    <Card title="Money in" right={<span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${rows.length ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{rows.length ? "Paid" : "Not paid yet"}</span>}>
      {rows.length > 0 && (
        <div className="mb-3 relative overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead><tr><th className={`${head} text-left`}>Receipt</th><th className={`${head} text-left`}>Date</th><th className={`${head} text-right`}>Incl. VAT</th><th className={`${head} text-right`}>Without VAT</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className={cell}>{r.receipt_no ? (isAdmin ? <Link href={`/financial/money-in?m=${r.date.slice(0, 7)}`} className="text-navy hover:underline">{r.receipt_no}</Link> : r.receipt_no) : "-"}</td>
                  <td className={cell}>{fmtDate(r.date)}</td><td className={`${cell} text-right`}>฿{n2(Number(r.amount))}</td><td className={`${cell} text-right`}>฿{n2(Number(r.without_vat))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[13px] text-slate-500">
        {isAdmin ? <>Record it on the <Link href={`/financial/money-in?case=${caseId}`} className="text-navy hover:underline">Money in</Link> page and choose this case.</> : "Admin records it when the family has paid."} No invoice is needed.
      </p>
    </Card>
  );
}

export function VisaPayout({ free, visa, staff }: { free: boolean; visa: Visa; staff: string[] }) {
  const first = visa.rows.find((r) => r.pay_date) ?? visa.rows[0];
  const row = (k: string, v: React.ReactNode) => <div key={k} className="flex justify-between gap-3 border-b border-slate-100 py-2 text-sm"><span>{k}</span><span className="text-right">{v}</span></div>;
  return (
    <Card title="Team payout">
      {free ? <p className="text-[13px] text-slate-500">Free case: no payout.</p> : visa.team === null ? <p className="text-[13px] text-slate-500">No rate is set for this intake.</p> : (
        <>
          {row("Per case", fmtTHB(visa.team))}
          {staff.map((s) => row(s, `฿${n2(visa.team! / staff.length)}`))}
          {first && row("Counts in", fmtMonth(first.date))}
          {first?.pay_date && row(first.paid ? "Paid" : "Paid on", <strong>{fmtDate(first.pay_date)}</strong>)}
          <p className="mt-2.5 text-[13px] text-slate-500">Before WHT. {visa.rows.length ? "" : "Nothing is paid until the money is in."}</p>
        </>
      )}
    </Card>
  );
}
