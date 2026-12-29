"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";

export type ActivityIn = {
  id: string | null; name: string; type: string; price: number | null; from: string; to: string; teamPct: number; people: string[];
  supervisor: string | null; supervisorPct: number; allCosts: boolean; costs: { id: string | null; label: string; paid: number; vat: boolean }[];
};

// Adds or changes an activity. The rules (closed is locked, who can receive a share) are in the database.
// An error comes back to the form, so nothing typed is lost.
export async function saveActivity(_prev: string | null, a: ActivityIn): Promise<string | null> {
  const { supabase, me } = await getMe();
  if (me.role !== "admin") return "Only admin changes activities";
  const { data, error } = await supabase.rpc("save_activity", {
    p_id: a.id, p_name: a.name, p_type: a.type, p_price: a.price, p_from: a.from, p_to: a.to, p_team_pct: a.teamPct, p_people: a.people,
    p_supervisor: a.supervisor, p_supervisor_pct: a.supervisorPct, p_all_costs: a.allCosts, p_costs: a.costs,
  });
  if (error) return error.message;
  revalidatePath("/", "layout");
  redirect(`/activities/${data}?ok=1`);
}

async function run(fd: FormData, fn: string, args: Record<string, string>, done: (id: string) => string) {
  const { supabase, me } = await getMe();
  const id = String(fd.get("id") ?? "");
  if (me.role !== "admin") redirect("/activities");
  const { error } = await supabase.rpc(fn, { p_id: id, ...args });
  revalidatePath("/", "layout");
  redirect(error ? `/activities/${id}?err=${encodeURIComponent(error.message)}` : done(id));
}
export async function closeActivity(fd: FormData) { await run(fd, "close_activity", { p_month: String(fd.get("month") ?? "") }, (id) => `/activities/${id}?ok=1`); }
export async function reopenActivity(fd: FormData) { await run(fd, "reopen_activity", {}, (id) => `/activities/${id}?ok=reopened`); }
export async function deleteActivity(fd: FormData) { await run(fd, "delete_activity", {}, () => "/activities?ok=deleted"); }
