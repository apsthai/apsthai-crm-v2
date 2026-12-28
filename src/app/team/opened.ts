"use server";

import { getMe } from "@/lib/auth";

export async function crmOpened() {
  const { supabase, me } = await getMe();
  if (me.role === "staff") await supabase.rpc("crm_opened");
}
