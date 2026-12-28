import type { SupabaseClient } from "@supabase/supabase-js";

type Cycle = { start: string; end: string; label: string };
const ACTIVE = ["not_started", "in_progress"];

function fail(what: string, error: { message: string } | null) {
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
}

async function stagesFor(sb: SupabaseClient, caseIds: string[]) {
  if (!caseIds.length) return new Map<string, string>();
  const { data, error } = await sb.from("v_case_progress").select("case_id, furthest_stage_en").in("case_id", caseIds);
  fail("case stages", error);
  return new Map((data ?? []).map((r) => [r.case_id as string, (r.furthest_stage_en as string) ?? "Not started"]));
}

// Points, cases by stage and what waits for Admin: the right side of Today.
export async function loadMine(sb: SupabaseClient, staffId: string, cycle: Cycle) {
  const [cs, pts, kpi, team] = await Promise.all([
    sb.from("case_staff").select("case_id, case:cases(id, overall_status, category_id)").eq("staff_id", staffId).is("end_date", null),
    sb.from("points_ledger").select("points, case:cases(category:categories(name_en))")
      .eq("staff_id", staffId).gte("date", cycle.start).lte("date", cycle.end),
    sb.from("kpi_targets").select("points").eq("staff_id", staffId).eq("cycle_start", cycle.start).maybeSingle(),
    sb.rpc("team_points", { p_from: cycle.start, p_to: cycle.end }),
  ]);
  fail("my cases", cs.error); fail("my points", pts.error); fail("KPI", kpi.error); fail("team points", team.error);

  const myCases = ((cs.data ?? []) as unknown as { case: { id: string; overall_status: string; category_id: string } }[])
    .map((r) => r.case).filter((c) => ACTIVE.includes(c.overall_status));
  const ids = myCases.map((c) => c.id);
  const stage = await stagesFor(sb, ids);
  const byStage = new Map<string, number>();
  for (const id of ids) { const s = stage.get(id) ?? "Not started"; byStage.set(s, (byStage.get(s) ?? 0) + 1); }

  const byService = new Map<string, number>();
  let points = 0;
  for (const p of (pts.data ?? []) as unknown as { points: number; case: { category: { name_en: string } } }[]) {
    const v = Number(p.points); points += v;
    byService.set(p.case.category.name_en, (byService.get(p.case.category.name_en) ?? 0) + v);
  }

  const { data: waiting, error: wErr } = ids.length
    ? await sb.from("stage_updates").select("id, date, case:cases(id, intake, student:students(codename), category:categories(name_en))")
      .eq("approval", "pending").in("case_id", ids).order("date")
    : { data: [], error: null };
  fail("approvals", wErr);

  return {
    activeCases: ids.length,
    services: new Set(myCases.map((c) => c.category_id)).size,
    stages: [...byStage.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    points,
    pointsByService: [...byService.entries()].map(([name, pts]) => ({ name, pts })).sort((a, b) => b.pts - a.pts),
    kpi: kpi.data ? Number(kpi.data.points) : null,
    teamPoints: Number(team.data ?? 0),
    waiting: (waiting ?? []) as unknown as { id: string; date: string; case: { id: string; intake: string; student: { codename: string }; category: { name_en: string } } }[],
  };
}

// Company direction without money: for every staff member.
export async function loadCompany(sb: SupabaseClient, cycle: Cycle) {
  const [won, active] = await Promise.all([
    // A successful case counts in the cycle of its intake (owner rule 23 Nov 2026).
    sb.from("cases").select("id", { count: "exact", head: true }).eq("overall_status", "success")
      .gte("intake", cycle.start).lte("intake", cycle.end),
    sb.from("cases").select("id", { count: "exact", head: true }).in("overall_status", ACTIVE)
      .gte("intake", cycle.start).lte("intake", cycle.end),
  ]);
  fail("successful cases", won.error); fail("active cases", active.error);
  return { successful: won.count ?? 0, active: active.count ?? 0 };
}
