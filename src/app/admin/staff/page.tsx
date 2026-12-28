import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Flash } from "@/components/flash";
import { getMe, seesAll } from "@/lib/auth";
import { addDays, todayBangkok } from "@/lib/dates";
import { AdminHeader } from "../tabs";
import type { LeavingInfo } from "./leaving";
import { AddStaff, StaffTable, type StaffRow } from "./staff-table";

// The KPI cycle runs September to August.
const cycleOf = (iso: string) => `${Number(iso.slice(0, 4)) - (Number(iso.slice(5, 7)) >= 9 ? 0 : 1)}-09-01`;

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ cycle?: string; edit?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const sp = await searchParams;
  const today = todayBangkok();
  const current = cycleOf(today);
  const cycle = /^\d{4}$/.test(sp.cycle ?? "") ? `${sp.cycle}-09-01` : current;

  const [staffRes, kpiRes, cyclesRes, onCaseRes, teamRes, tasksRes, payRes, actRes, pieceRes, itemRes] = await Promise.all([
    sb.from("staff").select("id, codename, firstname, lastname, username, role, org, employment, handles_cases, active, auth_user_id, leaving_date")
      .order("active", { ascending: false }).order("codename"),
    sb.from("kpi_targets").select("staff_id, points").eq("cycle_start", cycle),
    sb.from("kpi_targets").select("cycle_start"),
    sb.from("case_staff").select("staff_id, end_date, kase:cases(overall_status)"),
    sb.from("team_members").select("staff_id, team:teams(name)"),
    sb.from("tasks").select("assigned_to").is("done_at", null),
    sb.from("payouts").select("id, staff_id, pay_date, status, total, paid_amount").eq("recipient_type", "staff").gte("pay_date", addDays(today, -45)).order("pay_date"),
    sb.from("activity_type_people").select("staff_id, type:activity_types(name)"),
    sb.from("piece_type_people").select("staff_id, type:piece_types(name)"),
    sb.from("work_item_people").select("staff_id"),
  ]);
  for (const r of [onCaseRes, teamRes, tasksRes, payRes, actRes, pieceRes, itemRes]) if (r.error) throw new Error(r.error.message);
  // In use = on a case, in a team, on a usual list in Types or on a Work log item. Only someone with none of these (and no login) can be deleted.
  const onCase = new Set([...(onCaseRes.data ?? []), ...(teamRes.data ?? []), ...(actRes.data ?? []), ...(pieceRes.data ?? []), ...(itemRes.data ?? [])].map((c) => c.staff_id as string));
  if (staffRes.error) throw new Error(staffRes.error.message);
  const kpi = new Map((kpiRes.data ?? []).map((k) => [k.staff_id as string, Number(k.points)]));
  const cycles = [...new Set([current, ...(cyclesRes.data ?? []).map((c) => c.cycle_start as string), cycle])].sort().reverse();
  const links = (onCaseRes.data ?? []) as unknown as { staff_id: string; end_date: string | null; kase: { overall_status: string } | null }[];
  const lists = [
    ...((teamRes.data ?? []) as unknown as { staff_id: string; team: { name: string } }[]).map((x) => [x.staff_id, x.team.name]),
    ...([...(actRes.data ?? []), ...(pieceRes.data ?? [])] as unknown as { staff_id: string; type: { name: string } }[]).map((x) => [x.staff_id, x.type.name]),
  ];
  const leaving = (id: string, date: string | null): LeavingInfo => ({
    leaving_date: date,
    lists: lists.filter(([s]) => s === id).map(([, n]) => n),
    cases: links.filter((l) => l.staff_id === id && !l.end_date && ["not_started", "in_progress"].includes(l.kase?.overall_status ?? "")).length,
    tasks: (tasksRes.data ?? []).filter((t) => t.assigned_to === id).length,
    payouts: (payRes.data ?? []).filter((p) => p.staff_id === id)
      .map((p) => ({ id: p.id, pay_date: p.pay_date, status: p.status, amount: Number(p.status === "paid" ? p.paid_amount ?? p.total : p.total) })),
  });
  const rows: StaffRow[] = (staffRes.data ?? []).map((r) => ({ ...r, leaving: leaving(r.id, r.leaving_date), kpi: kpi.get(r.id) ?? null, canDelete: !r.auth_user_id && !onCase.has(r.id) })) as StaffRow[];

  return (
    <AppShell active="/admin/staff">
      <AdminHeader active="/admin/staff" />
      <Flash ok={sp.ok} err={sp.err} />
      <StaffTable rows={rows} cycle={cycle} cycles={cycles} meId={me.id} today={today} edit={sp.edit} />
      <AddStaff cycle={current} />
    </AppShell>
  );
}
