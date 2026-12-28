import type { SupabaseClient } from "@supabase/supabase-js";
import { notLeft } from "@/lib/auth";
import type { Person, TypeOption } from "./shared";

// What the form needs to pick from: the types (from Admin, Types) and the people who can receive a share.
export async function loadChoices(sb: SupabaseClient, today: string, keepType?: string) {
  const [typeRes, staffRes] = await Promise.all([
    sb.from("activity_types").select("id, name, team_pct, supervisor_id, supervisor_pct, off_from, people:activity_type_people(staff_id)").order("sort_order").order("created_at"),
    sb.from("staff").select("id, codename").eq("active", true).eq("role", "staff").or(notLeft(today)).order("codename"),
  ]);
  for (const r of [typeRes, staffRes]) if (r.error) throw new Error(r.error.message);
  const staff = (staffRes.data ?? []) as Person[];
  const here = new Set(staff.map((s) => s.id));
  const types: TypeOption[] = (typeRes.data ?? []).filter((t) => !t.off_from || t.off_from > today || t.id === keepType).map((t) => ({
    id: t.id, name: t.name, teamPct: Number(t.team_pct), supervisorId: here.has(t.supervisor_id) ? t.supervisor_id : null, supervisorPct: Number(t.supervisor_pct),
    usual: t.people.map((p: { staff_id: string }) => p.staff_id).filter((id: string) => here.has(id)),
  }));
  return { types, staff };
}
