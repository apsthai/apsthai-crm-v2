"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";

export type BillIn = {
  id: string | null; supplier: string; no: string; paidOn: string; currency: string; total: number; thb: number; noTax: boolean; pp36: number | null; pnd54: number | null;
  lines: { label: string; activity_id: string; amount: number }[];
};

// Adds or changes one bill. The rules (lines add up, bill once, activity not closed) are in the database.
export async function saveBill(_prev: string | null, b: BillIn): Promise<string | null> {
  const { supabase, me } = await getMe();
  if (me.role !== "admin") return "Only admin records supplier bills";
  const { error } = await supabase.rpc("save_supplier_bill", {
    p_id: b.id, p_supplier: b.supplier, p_no: b.no, p_paid_on: b.paidOn, p_total: b.total, p_thb: b.thb, p_no_tax: b.noTax, p_pp36: b.pp36, p_pnd54: b.pnd54, p_lines: b.lines, p_currency: b.currency,
  });
  if (error) return error.message;
  revalidatePath("/", "layout");
  redirect("/financial/bills?ok=1");
}

export async function deleteBill(fd: FormData) {
  const { supabase, me } = await getMe();
  if (me.role !== "admin") redirect("/financial/bills");
  const { error } = await supabase.rpc("delete_supplier_bill", { p_id: String(fd.get("id") ?? "") });
  revalidatePath("/", "layout");
  redirect(`/financial/bills?${error ? `err=${encodeURIComponent(error.message)}` : "ok=deleted"}`);
}
