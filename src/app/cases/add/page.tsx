import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell, Card } from "@/components/app-shell";
import { getMe, isViewer } from "@/lib/auth";
import { caseOptions } from "@/lib/case-options";
import { addDays, todayBangkok } from "@/lib/dates";
import { AddForm } from "./add-form";

// From the New button: a task or a note, without opening the case first.
export default async function AddPage({ searchParams }: { searchParams: Promise<{ what?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (isViewer(me)) redirect("/cases");
  const note = (await searchParams).what === "note";
  const today = todayBangkok();
  // People add to their own cases; Admin to every open case (the database checks it too).
  const [all, mine] = await Promise.all([caseOptions(sb), sb.from("case_staff").select("case_id").eq("staff_id", me.id).is("end_date", null)]);
  const own = new Set((mine.data ?? []).map((x) => x.case_id as string));
  const cases = me.role === "admin" ? all : all.filter((c) => own.has(c.id));
  return (
    <AppShell active="/cases/new">
      <Link href="/dashboard" className="text-sm text-navy hover:underline">← Today</Link>
      <h1 className="text-2xl font-semibold text-slate-900">{note ? "Note on a case" : "Task on a case"}</h1>
      <Card className="w-full max-w-2xl">
        <AddForm key={note ? "note" : "task"} note={note} cases={cases} me={me.id} today={today}
          days={[{ label: "In 3 days", date: addDays(today, 3) }, { label: "Tomorrow", date: addDays(today, 1) }, { label: "Next week", date: addDays(today, 7) }]} />
      </Card>
    </AppShell>
  );
}
