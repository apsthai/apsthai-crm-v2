"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
function back(path: string, error?: { message: string } | null, ok = "1"): never {
  revalidatePath("/", "layout");
  redirect(`${path}?${error ? `err=${encodeURIComponent(error.message)}` : `ok=${ok}`}`);
}

export async function saveNotice(fd: FormData) {
  const { supabase, me } = await getMe();
  if (me.role !== "admin") redirect("/dashboard");
  const id = s(fd, "id"), body = s(fd, "body");
  if (!body) back("/team", { message: "Write the notice first" });
  const { error } = id ? await supabase.from("notices").update({ body }).eq("id", id) : await supabase.from("notices").insert({ body });
  back("/team", error, id ? "1" : "sent");
}

export async function deleteNotice(fd: FormData) {
  const { supabase, me } = await getMe();
  if (me.role !== "admin") redirect("/dashboard");
  const { error } = await supabase.from("notices").delete().eq("id", s(fd, "id"));
  back("/team", error, "deleted");
}

// "I have read this" on Today.
export async function readNotice(fd: FormData) {
  const { supabase } = await getMe();
  const { error } = await supabase.from("notice_reads").insert({ notice_id: s(fd, "id") });
  if (error && error.code !== "23505") back("/dashboard", error); // already read in another tab is fine
  revalidatePath("/", "layout");
  redirect("/dashboard");
}
