import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getMe } from "@/lib/auth";
import { todayBangkok } from "@/lib/dates";
import { ActivityForm } from "../activity-form";
import { loadChoices } from "../load";

export default async function NewActivityPage() {
  const { supabase: sb, me } = await getMe();
  if (me.role !== "admin") redirect("/activities");
  const today = todayBangkok();
  const { types, staff } = await loadChoices(sb, today);
  return (
    <AppShell active="/activities">
      <Link href="/activities" className="-mb-3 text-sm text-navy hover:underline">← Activities</Link>
      <h1 className="text-2xl font-semibold text-slate-900">New activity</h1>
      {types.length ? <ActivityForm types={types} staff={staff} today={today} canEdit />
        : <p className="text-sm text-slate-500">Add a type in <Link href="/admin/types" className="text-navy underline">Admin, Types</Link> first.</p>}
    </AppShell>
  );
}
