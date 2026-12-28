import Link from "next/link";
import { AppShell, Tile } from "@/components/app-shell";
import { Flash } from "@/components/flash";
import { getMe, seesAll } from "@/lib/auth";
import { addMonths, fmtDate, fmtMonth, monthStart, todayBangkok } from "@/lib/dates";
import { ActivityTable } from "./activity-table";
import type { ActivityRow } from "./shared";

// Courses, competitions and US Application. Everyone sees the names; the money only admin, the viewer and its own team.
export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  const sp = await searchParams;
  const today = todayBangkok(), month = monthStart(today);
  const [listRes, schedRes] = await Promise.all([
    sb.rpc("activity_list"),
    sb.from("payout_schedules").select("period_start, pay_date").eq("cycle", "next_month").eq("period_start", month).maybeSingle(),
  ]);
  for (const r of [listRes, schedRes]) if (r.error) throw new Error(r.error.message);
  const rows = (listRes.data ?? []) as ActivityRow[];
  const n = (state: string) => String(rows.filter((r) => r.state === state).length);
  const pay = schedRes.data?.pay_date as string | undefined;

  return (
    <AppShell active="/activities">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Activities</h1>
          <p className="mt-0.5 text-sm text-slate-500">Courses, competitions and US Application. Money in and profit are shown without VAT.{!seesAll(me) && " You see the money of the activities you are on."}</p>
        </div>
        {me.role === "admin" && <Link href="/activities/new" className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-dark">+ New activity</Link>}
      </div>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Tile label="Open" value={n("open")} sub="Still running" />
        <Tile label="Waiting for costs" value={n("waiting")} sub="A cost is still missing" />
        <Tile label="Ready to close" value={n("ready")} sub="Close it to count in this month" />
        <Tile label={`Closed in ${fmtMonth(month)}`} value={String(rows.filter((r) => r.closed_month === month).length)} sub={pay ? `Checked in ${fmtMonth(addMonths(month, 1))}, paid ${fmtDate(pay)}` : undefined} />
      </div>
      <ActivityTable rows={rows} today={today} payIfNow={pay ? `${fmtDate(pay)} if closed in ${fmtMonth(month)}` : ""} />
    </AppShell>
  );
}
