"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { backOf, fromOf, workHref } from "./shared";

// Send work: everything is written through the database functions, which check who may do what.
const s = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v === "" ? null : v;
};

// An error comes back to the form, so nothing typed is lost.
export async function saveWork(_: string | null, fd: FormData): Promise<string | null> {
  const { supabase } = await getMe();
  const about = s(fd, "no_case") ? null : s(fd, "case_id");
  if (!about && !s(fd, "no_case")) return "Choose the case, or tick Not about a case";
  const { data, error } = await supabase.rpc("save_sent_work", {
    p_id: s(fd, "id"), p_case: about, p_title: s(fd, "title"), p_details: s(fd, "details"), p_to: s(fd, "to"), p_due: s(fd, "due"),
  });
  if (error) return error.message;
  revalidatePath("/", "layout");
  done(here(fd, data as string), null, s(fd, "id") ? "1" : "sent");
}

const PATH = /^\/(dashboard|cases\/[0-9a-f-]{36}|sent)(\?[\w=&-]*)?$/;
const here = (fd: FormData, id = s(fd, "id")!) => workHref(id, fromOf(s(fd, "from")));
function done(path: string, error?: { message: string } | null, ok = "1"): never {
  revalidatePath("/", "layout");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `err=${encodeURIComponent(error.message)}` : `ok=${ok}`}`);
}

const STEP: Record<string, string> = { accepted: "accepted", done: "done", cancelled: "cancelled", reopened: "reopened", passed: "passed", more_time: "asked" };

export async function workStep(fd: FormData) {
  const { supabase } = await getMe();
  const id = s(fd, "id")!;
  const { error } = await supabase.rpc("sent_work_step", { p_id: id, p_step: s(fd, "step"), p_day: s(fd, "day"), p_to: s(fd, "to"), p_body: s(fd, "body") });
  const to = s(fd, "back"), step = s(fd, "step") ?? "";
  done(to && PATH.test(to) ? to : here(fd, id), error, STEP[step]);
}

export async function deleteWork(fd: FormData) {
  const { supabase } = await getMe();
  const { data: w } = await supabase.from("sent_work").select("case_id").eq("id", s(fd, "id")!).maybeSingle();
  const { error } = await supabase.rpc("delete_sent_work", { p_id: s(fd, "id") });
  done(error ? here(fd) : backOf(fromOf(s(fd, "from")), w?.case_id ?? null)[0], error, "deleted");
}

export async function saveReply(_: string | null, fd: FormData): Promise<string | null> {
  const { supabase } = await getMe();
  const { error } = await supabase.rpc("save_work_reply", { p_id: s(fd, "reply_id"), p_work: s(fd, "id"), p_body: s(fd, "body") });
  if (error) return error.message;
  revalidatePath("/", "layout");
  redirect(here(fd));
}

export async function deleteReply(fd: FormData) {
  const { supabase } = await getMe();
  const { error } = await supabase.rpc("delete_work_reply", { p_id: s(fd, "reply_id") });
  done(here(fd), error, "deleted");
}

// Called once the page is open in the browser (not while a link is only being prefetched).
export async function markSeen(id: string) {
  const { supabase } = await getMe();
  await supabase.rpc("work_seen", { p_id: id });
  revalidatePath("/", "layout");
}
