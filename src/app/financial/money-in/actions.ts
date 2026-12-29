"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";

export type PartIn = {
  kind: string; amount: number; invoice_id?: string; lines?: { receivable_id: string; amount: number }[]; case_id?: string | null; activity_id?: string; what?: string;
};
export type ReceiptIn = { id: string | null; no: string; date: string; payer: string; amount: number; wht: number; parts: PartIn[] };

// Adds or changes one receipt. The rules (number once, parts add up, round not checked yet) are in the database.
// An error comes back to the form, so nothing typed is lost.
export async function saveReceipt(_prev: string | null, r: ReceiptIn): Promise<string | null> {
  const { supabase, me } = await getMe();
  if (me.role !== "admin") return "Only admin records money in";
  const { error } = await supabase.rpc("save_receipt", {
    p_id: r.id, p_no: r.no, p_date: r.date, p_payer: r.payer, p_amount: r.amount, p_wht: r.wht, p_parts: r.parts,
  });
  if (error) return error.message;
  revalidatePath("/", "layout");
  redirect(`/financial/money-in?m=${r.date.slice(0, 7)}&ok=1`);
}

export async function deleteReceipt(fd: FormData) {
  const { supabase, me } = await getMe();
  const url = `/financial/money-in?m=${String(fd.get("m") ?? "")}`;
  if (me.role !== "admin") redirect(url);
  const { error } = await supabase.rpc("delete_receipt", { p_id: String(fd.get("id") ?? "") });
  revalidatePath("/", "layout");
  redirect(`${url}&${error ? `err=${encodeURIComponent(error.message)}` : "ok=deleted"}`);
}
