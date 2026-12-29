import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMe, seesAll } from "@/lib/auth";
import { addMonths, fmtDate, fmtMonth } from "@/lib/dates";
import { n2 } from "@/lib/fin";
import { PrintButton } from "../../invoices/[id]/print/print-button";

const NAVY = "#1f3864";
type One<T> = T | T[] | null;
const one = <T,>(x: One<T>): T | null => (Array.isArray(x) ? x[0] ?? null : x);

type Line = {
  id: string; corrects_id: string | null; line_type: string; base_thb: number | null; share: number | null; amount: number; note: string | null; created_at: string;
  rule: One<{ method: string; value: number | null }>;
  work: One<{ title: string | null; date: string; qty: number; rate: number; type: One<{ name: string }> }>;
  activity_part: string | null; activity: One<{ name: string; closed_month: string | null; team_pct: number; supervisor_pct: number; type: One<{ name: string }> }>;
  kase: One<{ intake: string | null; student: One<{ codename: string }>; category: One<{ name_en: string }> }>;
  pl: One<{ payment: One<{ received_date: string; receipt: One<{ receipt_no: string }>; invoice: One<{ invoice_no: string | null }> }>;
    rv: One<{ school: One<{ name: string }>; app: One<{ product: One<{ school: One<{ name: string }> }> }> }> }>;
};

type Source = { id: string; amount: number; note: string | null; payout: One<{ pay_date: string }>; work: One<{ title: string | null; type: One<{ name: string }> }>;
  activity: One<{ name: string }>; kase: One<{ student: One<{ codename: string }> }> };
const sourceName = (x: Source) => one(one(x.kase)?.student ?? null)?.codename ?? one(one(x.work)?.type ?? null)?.name ?? one(x.activity)?.name ?? x.note;
const signed = (n: number) => `${n < 0 ? "−" : ""}${n2(Math.abs(n))}`;

async function load(id: string) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const { data } = await sb.from("payouts")
    .select(`id, recipient_type, pay_date, status, total, paid_date, paid_amount, note,
      staff:staff!payouts_staff_id_fkey(codename, firstname, lastname, leaving_date), partner:partners(name),
      lines:payout_lines(id, corrects_id, line_type, base_thb, share, amount, note, created_at, rule:payout_rules(method, value),
        work:work_items(title, date, qty, rate, type:piece_types(name)),
        activity_part, activity:activities(name, closed_month, team_pct, supervisor_pct, type:activity_types(name)),
        kase:cases(intake, student:students(codename), category:categories(name_en)),
        pl:payment_lines(payment:payments(received_date, receipt:receipts(receipt_no), invoice:invoices(invoice_no)), rv:receivables(school:schools(name), app:applications(product:products(school:schools(name))))))`)
    .eq("id", id).maybeSingle();
  return { sb, p: data };
}

function whoOf(p: NonNullable<Awaited<ReturnType<typeof load>>["p"]>) {
  const st = one(p.staff as One<{ codename: string; firstname: string | null; lastname: string | null }>);
  const pa = one(p.partner as One<{ name: string }>);
  return st ? { short: st.codename, full: [st.firstname, st.lastname].filter(Boolean).join(" ") || st.codename } : { short: pa?.name ?? "", full: pa?.name ?? "" };
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { p } = await load((await params).id);
  // The title becomes the PDF's file name when saved from the browser.
  return { title: p ? `Payout ${whoOf(p).short} ${p.pay_date}` : "Payout" };
}

// One person's (or partner's) payout for one round, as an A4 page to print or save as PDF and send to them.
export default async function PayoutSummary({ params }: { params: Promise<{ id: string }> }) {
  const { sb, p } = await load((await params).id);
  if (!p) notFound();
  const { data: co } = await sb.from("company_settings").select("name_en, address_en, phone, email, tax_id").eq("single", true).maybeSingle();
  const c = (co ?? {}) as Record<string, string | null>;
  const team = p.recipient_type === "staff";
  const who = whoOf(p);
  const lines = [...(p.lines as unknown as Line[])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  // The month this round pays for, from the pay dates.
  const { data: sched } = await sb.from("payout_schedules").select("period_start").eq("cycle", "next_month")
    .eq(team ? "pay_date" : "partner_pay_date", p.pay_date).limit(1).maybeSingle();
  const moneyMonth = sched?.period_start ?? addMonths(`${p.pay_date.slice(0, 7)}-01`, team ? -2 : -1);
  const left = one(p.staff as One<{ leaving_date: string | null }>)?.leaving_date;
  const notPaid = p.status !== "paid" && !!left && left <= p.pay_date;
  // The lines that corrections in this round belong to, for their name and the round they were paid in.
  const srcIds = lines.flatMap((l) => l.corrects_id ?? []);
  const { data: srcData } = srcIds.length
    ? await sb.from("payout_lines").select("id, amount, note, payout:payouts(pay_date), work:work_items(title, type:piece_types(name)), activity:activities(name), kase:cases(student:students(codename))").in("id", srcIds)
    : { data: [] };
  const sources = new Map(((srcData ?? []) as unknown as Source[]).map((x) => [x.id, x]));
  const hasFix = lines.some((l) => l.line_type === "adjustment");
  const hasAct = lines.some((l) => l.activity);
  const hasWork = team && (hasAct || hasFix || lines.some((l) => l.work));
  const total = Number(p.total);
  const status = p.status === "paid" ? `Paid ${fmtDate(p.paid_date)} · ฿${n2(Number(p.paid_amount ?? total))}`
    : notPaid ? `Not paid: left on ${fmtDate(left)}` : p.status === "reviewed" ? `Checked · to be paid ${fmtDate(p.pay_date)}` : "Not checked yet (draft)";
  const cell = { padding: "6px 8px", borderBottom: "1px solid #e5e7eb" } as const;
  const head = { padding: "6px 8px", textAlign: "left" as const, fontWeight: 600 };

  return (
    <div className="min-h-dvh bg-slate-200 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 0 } @media print { .no-print { display: none !important } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[820px] flex-wrap items-center justify-between gap-3 px-4">
        <Link href={`/financial/payouts?m=${moneyMonth.slice(0, 7)}`} className="text-sm text-navy hover:underline">← Back to payouts</Link>
        <div className="flex items-center gap-3">
          {p.status === "draft" && <span className="text-sm text-amber-800">Not checked yet: amounts can still change.</span>}
          <PrintButton />
        </div>
      </div>
      <div style={{ width: 794, minHeight: 1123, boxSizing: "border-box", padding: "56px 64px", background: "#fff", color: "#111827", fontSize: 13,
        fontFamily: "'IBM Plex Sans Thai', Arial, sans-serif", display: "flex", flexDirection: "column", gap: 20 }}
        className="mx-auto shadow-lg print:shadow-none">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 24, paddingBottom: 14, borderBottom: `2px solid ${NAVY}` }}>
          <Image src="/apsthai-seal.png" unoptimized alt="APSthai company seal" width={88} height={97} style={{ objectFit: "contain" }} />
          <div style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ fontSize: 19, fontWeight: 700, color: NAVY }}>{c.name_en}</div>
            <div style={{ fontSize: 11, maxWidth: 420 }}>{c.address_en}</div>
            <div style={{ fontSize: 11 }}>{[c.phone && `Tel: ${c.phone}`, c.email && `Email: ${c.email}`].filter(Boolean).join(" | ")}</div>
          </div>
        </div>

        <div style={{ textAlign: "center", fontSize: 24, fontWeight: 700, color: NAVY }}>
          PAYOUT SUMMARY
          <div style={{ fontSize: 13, fontWeight: 400, color: "#374151", marginTop: 2 }}>{hasWork ? `Team pay · ${fmtMonth(moneyMonth)} round` : `${team ? "Team commission" : "Partner share"} · money in ${fmtMonth(moneyMonth)}`}</div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 24 }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#6b7280", letterSpacing: "0.06em" }}>{team ? "PAID TO" : "PARTNER"}</div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{who.full}</div>
            {team && who.full !== who.short && <div>({who.short})</div>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "4px 12px", alignContent: "start" }}>
            <div style={{ fontWeight: 700, textAlign: "right" }}>Pay date</div><div style={{ textAlign: "right" }}>{fmtDate(p.pay_date)}</div>
            <div style={{ fontWeight: 700, textAlign: "right" }}>Status</div><div style={{ textAlign: "right" }}>{status}</div>
          </div>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: NAVY, color: "#fff" }}>
              <th style={{ ...head, width: 28, textAlign: "center" }}>No.</th>
              <th style={head}>{hasWork ? "Student or work" : "Student · service"}</th>
              <th style={head}>{hasWork ? "Invoice · date" : "Invoice · money in"}</th>
              <th style={{ ...head, textAlign: "right" }}>{team ? hasWork ? "Before split (THB)" : "Without VAT (THB)" : "THB in"}</th>
              <th style={{ ...head, textAlign: "right" }}>Share</th>
              <th style={{ ...head, textAlign: "right" }}>Amount (THB)</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const k = one(l.kase);
              const pl = one(l.pl);
              const pay = one(pl?.payment ?? null);
              const rv = one(pl?.rv ?? null);
              // The payer school, or for an amount added by hand the school the student applied to.
              const school = one(rv?.school ?? null)?.name ?? one(one(one(rv?.app ?? null)?.product ?? null)?.school ?? null)?.name;
              const rule = one(l.rule);
              const work = one(l.work);
              const act = one(l.activity);
              const part = (n: number | null) => (n && Number(n) < 1 ? ` × 1/${Math.round(1 / Number(n))}` : "");
              const src = l.corrects_id ? sources.get(l.corrects_id) : undefined;
              const adjust = l.line_type === "adjustment";
              const share = adjust ? "" : act ? (l.activity_part === "supervisor" ? `${Number(act.supervisor_pct)}%` : `${Number(act.team_pct)}%${part(l.share)}`) : work ? (Number(l.share) < 1 ? `1/${Math.round(1 / Number(l.share))}` : "All") : team
                ? `${rule?.method === "percent" ? `${Number(rule.value)}%` : "Fixed"}${l.share && Number(l.share) < 1 ? ` × 1/${Math.round(1 / Number(l.share))}` : ""}`
                : `${Math.round(Number(l.share ?? 0) * 10000) / 100}%`;
              return (
                <tr key={l.id} style={{ background: i % 2 ? "#f9fafb" : "#fff" }}>
                  <td style={{ ...cell, textAlign: "center" }}>{i + 1}</td>
                  <td style={cell}>
                    <div style={{ fontWeight: 600 }}>{one(k?.student ?? null)?.codename ?? one(work?.type ?? null)?.name ?? act?.name ?? (adjust ? `Correction${src ? `: ${sourceName(src)}` : ""}` : l.note)}</div>
                    <div style={{ color: "#6b7280" }}>{adjust ? l.note : act ? one(act.type)?.name : work ? work.title : [one(k?.category ?? null)?.name_en, school].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td style={cell}>
                    <div>{one(pay?.invoice ?? null)?.invoice_no ?? one(pay?.receipt ?? null)?.receipt_no ?? (act ? (l.activity_part === "supervisor" ? "Supervisor" : "Team share") : work ? `${work.qty} × ฿${n2(Number(work.rate))}` : l.line_type === "commission" ? "Stage done" : "")}</div>
                    {src && <div style={{ color: "#6b7280" }}>Paid {fmtDate(one(src.payout)?.pay_date)}: {n2(Number(src.amount))}</div>}
                    {work && <div style={{ color: "#6b7280" }}>{fmtDate(work.date)}</div>}
                    {act && <div style={{ color: "#6b7280" }}>Closed in {fmtMonth(act.closed_month)}</div>}
                    {pay && <div style={{ color: "#6b7280" }}>{fmtDate(pay.received_date)}</div>}
                  </td>
                  <td style={{ ...cell, textAlign: "right" }}>{l.base_thb != null ? n2(Number(l.base_thb)) : ""}</td>
                  <td style={{ ...cell, textAlign: "right" }}>{share}</td>
                  <td style={{ ...cell, textAlign: "right", fontWeight: 600 }}>{signed(Number(l.amount))}</td>
                </tr>
              );
            })}
            {lines.length === 0 && <tr><td colSpan={6} style={{ ...cell, textAlign: "center", color: "#6b7280" }}>Nothing in this round.</td></tr>}
          </tbody>
        </table>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 40, padding: "7px 0", borderTop: `2px solid ${NAVY}`, borderBottom: `2px solid ${NAVY}`, fontSize: 14, fontWeight: 700 }}>
          <span>{team ? "TOTAL BEFORE WHT (THB)" : "TOTAL (THB)"}</span><span>{signed(total)}</span>
        </div>
        {p.status === "paid" && Number(p.paid_amount ?? total) !== total && (
          <div style={{ textAlign: "right", fontSize: 12 }}>Transferred: ฿{n2(Number(p.paid_amount))}{p.note ? ` · ${p.note}` : ""}</div>
        )}
        {p.note && !(p.status === "paid" && Number(p.paid_amount ?? total) !== total) && <div style={{ fontSize: 12 }}>Note: {p.note}</div>}

        <div style={{ marginTop: "auto", fontSize: 11, color: "#4b5563", display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontWeight: 700, color: NAVY }}>How this is worked out</div>
          {team ? (
            <div>Commission is a percentage of the money the school paid us, without VAT, counted in the month the money came in.
              When two people share a case, the amount is split equally (1/2).
              {lines.some((l) => l.work) && " Work paid per piece is the number of pieces times the rate, split equally between the people on it."}
              {hasFix && " A correction adds or takes off the difference on something already paid in an earlier round."}
              {hasAct && " For an activity, the team shares a percentage of its profit (money in without VAT, minus costs); a supervisor gets a percentage of what is left after the team."} Paid on the pay date above.</div>
          ) : (
            <div>The partner&apos;s share is the agreed percentage of the THB that came in for the students it referred, VAT included.
              Paid on the last day of the month after the money came in (27 December in December).</div>
          )}
          <div style={{ marginTop: 6 }}>Questions about this summary: please contact APSthai{c.email ? ` at ${c.email}` : ""}.</div>
        </div>
      </div>
    </div>
  );
}
