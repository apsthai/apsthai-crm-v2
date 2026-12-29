import type { SupabaseClient } from "@supabase/supabase-js";
import { notLeft } from "@/lib/auth";
import { daysBetween, fmtDate } from "@/lib/dates";

// Work that somebody sent to somebody (Send work).
export type SentWork = {
  id: string; case_id: string | null; title: string; details: string | null; from_id: string; to_id: string; due_date: string;
  accepted_at: string | null; done_at: string | null; cancelled_at: string | null; created_at: string;
  case: { student: { codename: string }; category: { name_en: string } } | null;
};
export const WORK = "id, case_id, title, details, from_id, to_id, due_date, accepted_at, done_at, cancelled_at, created_at, case:cases(student:students(codename), category:categories(name_en))";

// Where a sent work page was opened from, so its back link goes there. It travels in the address as ?from=.
export type From = "today" | "you" | "to" | "all" | "case" | "reminders";
export const fromOf = (v: unknown): From => (["you", "to", "all", "case", "reminders"].includes(String(v)) ? String(v) as From : "today");
export const workHref = (id: string, from: From) => (from === "today" ? `/sent/${id}` : `/sent/${id}?from=${from}`);
export function backOf(from: From, caseId: string | null): [string, string] {
  if (from === "case" && caseId) return [`/cases/${caseId}`, "Case"];
  if (from === "reminders") return ["/reminders", "Reminders"];
  return from === "you" || from === "to" || from === "all" ? [`/sent?v=${from}`, "Sent work"] : ["/dashboard", "Today"];
}

export const isOpen = (w: SentWork) => !w.done_at && !w.cancelled_at;
export function workState(w: SentWork): [string, string] {
  if (w.cancelled_at) return ["Cancelled", "bg-slate-200 text-slate-700"];
  if (w.done_at) return ["Done", "bg-emerald-50 text-emerald-700"];
  return w.accepted_at ? ["Being done", "bg-navy-50 text-navy"] : ["Not accepted yet", "bg-amber-50 text-amber-800"];
}
export const aboutCase = (w: SentWork) => (w.case ? `${w.case.student.codename} · ${w.case.category.name_en}` : "Not about a case");

// "2 days late", "Today" or the date.
export function dueText(due: string, today: string) {
  const d = daysBetween(due, today);
  return d > 0 ? `${d} ${d === 1 ? "day" : "days"} late` : d === 0 ? "Today" : fmtDate(due);
}

// Everybody who can be sent work: has a login, still works here and is not the viewer.
export async function workPeople(sb: SupabaseClient, today: string) {
  const { data, error } = await sb.from("staff").select("id, codename").eq("active", true).neq("role", "viewer").not("auth_user_id", "is", null).or(notLeft(today)).order("codename");
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; codename: string }[];
}
