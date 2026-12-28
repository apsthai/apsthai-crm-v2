"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";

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
  redirect(`/sent/${data}?ok=1`);
}

const PATH = /^\/(dashboard|cases\/[0-9a-f-]{36}|sent)(\?[\w=&-]*)?$/;
function done(path: string, error?: { message: string } | null): never {
  revalidatePath("/", "layout");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `err=${encodeURIComponent(error.message)}` : "ok=1"}`);
}

export async function workStep(fd: FormData) {
  const { supabase } = await getMe();
  const id = s(fd, "id")!;
  const { error } = await supabase.rpc("sent_work_step", { p_id: id, p_step: s(fd, "step"), p_day: s(fd, "day"), p_to: s(fd, "to"), p_body: s(fd, "body") });
  const from = s(fd, "back");
  done(from && PATH.test(from) ? from : `/sent/${id}`, error);
}

export async function deleteWork(fd: FormData) {
  const { supabase } = await getMe();
  const { error } = await supabase.rpc("delete_sent_work", { p_id: s(fd, "id") });
  done(error ? `/sent/${s(fd, "id")}` : "/dashboard", error);
}

export async function saveReply(_: string | null, fd: FormData): Promise<string | null> {
  const { supabase } = await getMe();
  const { error } = await supabase.rpc("save_work_reply", { p_id: s(fd, "reply_id"), p_work: s(fd, "id"), p_body: s(fd, "body") });
  if (error) return error.message;
  revalidatePath("/", "layout");
  redirect(`/sent/${s(fd, "id")}`);
}

export async function deleteReply(fd: FormData) {
  const { supabase } = await getMe();
  const { error } = await supabase.rpc("delete_work_reply", { p_id: s(fd, "reply_id") });
  done(`/sent/${s(fd, "id")}`, error);
}

// Called once the page is open in the browser (not while a link is only being prefetched).
export async function markSeen(id: string) {
  const { supabase } = await getMe();
  await supabase.rpc("work_seen", { p_id: id });
  revalidatePath("/", "layout");
}
