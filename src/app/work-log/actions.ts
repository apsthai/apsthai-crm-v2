"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMe, isViewer } from "@/lib/auth";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim() || null;
const num = (v: string | null) => (v === null ? null : Number(v.replace(/,/g, "")));

// Adds or changes one item. The rules (link once, rate, who may change it, round not checked yet) are in the database.
// An error comes back to the form, so nothing typed is lost.
export async function saveItem(_prev: string | null, fd: FormData): Promise<string | null> {
  const { supabase, me } = await getMe();
  if (isViewer(me)) return "Not allowed";
  const type = s(fd, "type")!, date = s(fd, "date");
  const qty = num(s(fd, "qty")), rate = num(s(fd, "rate"));
  if (qty !== null && !Number.isInteger(qty)) return "Enter how many, as a whole number";
  if (rate !== null && !(rate > 0)) return "Enter the amount for each one";
  const { error } = await supabase.rpc("save_work_item", {
    p_id: s(fd, "id"), p_type: type, p_date: date, p_link: s(fd, "link"), p_title: s(fd, "title"), p_qty: qty, p_rate: rate,
    p_staff: fd.getAll("staff").map(String),
  });
  if (error) return error.message;
  revalidatePath("/", "layout");
  // Show the month or quarter the item went into.
  redirect(`/work-log?t=${type}&p=${date}&ok=1`);
}

export async function deleteItem(fd: FormData) {
  const { supabase, me } = await getMe();
  const url = `/work-log?t=${s(fd, "type")}&p=${s(fd, "p")}`;
  if (isViewer(me)) redirect(url);
  const { error } = await supabase.rpc("delete_work_item", { p_id: s(fd, "id") });
  revalidatePath("/", "layout");
  redirect(`${url}&${error ? `err=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
