import type { SupabaseClient } from "@supabase/supabase-js";
import { type SentWork, WORK } from "@/app/sent/shared";
import { notLeft } from "./auth";
import { daysBetween, fmtMonth } from "./dates";

// Open tasks, sent work and active cases of the team: the numbers on Today and the list behind them (Reminders).
export const QUIET_DAYS = 14;

type CaseInfo = { id: string; intake: string | null; overall_status: string; updated_at: string; student: { codename: string }; category: { name_en: string } };
export type OpenTask = { id: string; title: string; due_date: string; assigned_to: string | null; case: CaseInfo };
export type OpenCase = CaseInfo & { staff: string[]; noNext: boolean; quietDays: number; touched: string; line: string };
export type OpenWork = SentWork & { late: boolean };

export async function loadWorkload(sb: SupabaseClient, today: string) {
  const [staffRes, taskRes, caseRes, linkRes, progRes, upRes, workRes] = await Promise.all([
    sb.from("staff").select("id, codename").eq("active", true).eq("handles_cases", true).or(notLeft(today)).order("codename"),
    sb.from("tasks").select("id, title, due_date, assigned_to, case:cases(id, intake, overall_status, updated_at, student:students(codename), category:categories(name_en))")
      .is("done_at", null).order("due_date"),
    sb.from("cases").select("id, intake, overall_status, updated_at, student:students(codename), category:categories(name_en)").in("overall_status", ["not_started", "in_progress"]),
    sb.from("case_staff").select("case_id, staff_id").is("end_date", null),
    sb.from("v_case_progress").select("case_id, furthest_stage_en"),
    sb.from("stage_updates").select("case_id, created_at").order("created_at", { ascending: false }),
    sb.from("sent_work").select(WORK).is("done_at", null).is("cancelled_at", null).order("due_date"), // RLS: a viewer gets none
  ]);
  for (const r of [staffRes, taskRes, caseRes, linkRes, progRes, upRes, workRes]) if (r.error) throw new Error(r.error.message);

  const staffOf = new Map<string, string[]>();
  for (const l of (linkRes.data ?? []) as { case_id: string; staff_id: string }[]) staffOf.set(l.case_id, [...(staffOf.get(l.case_id) ?? []), l.staff_id]);
  const stage = new Map((progRes.data ?? []).map((p) => [p.case_id as string, (p.furthest_stage_en as string) ?? "Not started"]));
  const moved = new Map<string, string>();
  for (const u of (upRes.data ?? []) as { case_id: string; created_at: string }[]) if (!moved.has(u.case_id)) moved.set(u.case_id, u.created_at);
  const tasks = (taskRes.data ?? []) as unknown as OpenTask[];
  const withTask = new Set(tasks.map((t) => t.case.id));
  const line = (c: CaseInfo) => `${c.category.name_en} · ${c.intake ? fmtMonth(c.intake) : "no intake"} · ${stage.get(c.id) ?? "Not started"}`;
  const cases: OpenCase[] = ((caseRes.data ?? []) as unknown as CaseInfo[]).map((c) => {
    const touched = [c.updated_at, moved.get(c.id) ?? ""].sort().reverse()[0].slice(0, 10);
    return { ...c, staff: staffOf.get(c.id) ?? [], noNext: !withTask.has(c.id), touched, quietDays: daysBetween(touched, today), line: line(c) };
  });
  return {
    staff: (staffRes.data ?? []) as { id: string; codename: string }[],
    tasks, cases, taskLine: (t: OpenTask) => line(t.case),
    work: ((workRes.data ?? []) as unknown as SentWork[]).map((w): OpenWork => ({ ...w, late: w.due_date < today })),
  };
}
export type Workload = Awaited<ReturnType<typeof loadWorkload>>;

// One person's numbers. Late counts tasks and work that was sent to them.
export function personLoad(l: Workload, id: string, today: string) {
  const tasks = l.tasks.filter((t) => t.assigned_to === id);
  const work = l.work.filter((w) => w.to_id === id);
  const cases = l.cases.filter((c) => c.staff.includes(id));
  return {
    open: tasks.length + work.length,
    late: tasks.filter((t) => t.due_date < today).length + work.filter((w) => w.late).length,
    noNext: cases.filter((c) => c.noNext).length,
    quiet: cases.filter((c) => c.quietDays >= QUIET_DAYS).length,
  };
}
