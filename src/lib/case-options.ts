import type { SupabaseClient } from "@supabase/supabase-js";
import type { CaseOption } from "@/components/case-pick";
import { fmtMonth } from "./dates";

// The open cases to pick from, by student name. `also` is a case that must be in the list even when it is closed.
export async function caseOptions(sb: SupabaseClient, also?: string | null): Promise<CaseOption[]> {
  const base = sb.from("cases").select("id, intake, student:students(codename), category:categories(name_en)");
  const { data, error } = await (also && /^[0-9a-f-]{36}$/.test(also) ? base.or(`overall_status.in.(not_started,in_progress),id.eq.${also}`) : base.in("overall_status", ["not_started", "in_progress"]));
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as { id: string; intake: string | null; student: { codename: string }; category: { name_en: string } }[])
    .map((c) => ({ id: c.id, label: c.student.codename, sub: `${c.category.name_en}${c.intake ? ` · ${fmtMonth(c.intake)}` : ""}` }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.sub.localeCompare(b.sub));
}
