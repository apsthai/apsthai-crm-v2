"use server";

import { revalidatePath } from "next/cache";
import { getMe } from "@/lib/auth";

// Ticking on Today. These answer the row on the screen, so the row stays and can ask what comes next or be undone.
// RLS and the database functions decide who may do it.
export type Kind = "task" | "work";

export async function tick(kind: Kind, id: string, done: boolean): Promise<string | null> {
  const { supabase } = await getMe();
  if (kind === "work") return (await supabase.rpc("sent_work_step", { p_id: id, p_step: done ? "done" : "reopened" })).error?.message ?? null;
  const r = await supabase.from("tasks").update({ done_at: done ? new Date().toISOString() : null }).eq("id", id).select("id");
  return r.error?.message ?? (r.data?.length ? null : "You are not allowed to change this");
}

export async function accept(id: string): Promise<string | null> {
  const { supabase } = await getMe();
  const { error } = await supabase.rpc("sent_work_step", { p_id: id, p_step: "accepted" });
  revalidatePath("/", "layout");
  return error?.message ?? null;
}

// Move a task to another day. The numbers on the page follow at once.
export async function moveTask(id: string, due: string): Promise<string | null> {
  const { supabase } = await getMe();
  const r = await supabase.from("tasks").update({ due_date: due }).eq("id", id).select("id");
  revalidatePath("/", "layout");
  return r.error?.message ?? (r.data?.length ? null : "You are not allowed to change this");
}

// `to`: the person whose task was just done, when somebody else marks it.
export async function nextStep(caseId: string, title: string, due: string, to?: string | null): Promise<string | null> {
  const { supabase, me } = await getMe();
  if (!title.trim()) return "Write the next step";
  return (await supabase.from("tasks").insert({ case_id: caseId, title: title.trim(), due_date: due, assigned_to: to || me.id })).error?.message ?? null;
}
