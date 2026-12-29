import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell, Card } from "@/components/app-shell";
import { getMe, isViewer } from "@/lib/auth";
import { caseOptions } from "@/lib/case-options";
import { addDays, todayBangkok } from "@/lib/dates";
import { backOf, fromOf, workPeople } from "../shared";
import { WorkForm } from "../work-form";

export default async function NewWorkPage({ searchParams }: { searchParams: Promise<{ case?: string; from?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (isViewer(me)) redirect("/dashboard");
  const { case: from, from: list } = await searchParams;
  const today = todayBangkok();
  const [cases, people] = await Promise.all([caseOptions(sb, from), workPeople(sb, today)]);
  const caseId = cases.some((c) => c.id === from) ? from! : "";
  const place = caseId ? "case" : fromOf(list);
  const [back, name] = backOf(place, caseId || null);
  return (
    <AppShell active="/sent">
      <Link href={back} className="text-sm text-navy hover:underline">← {name}</Link>
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Send work</h1>
        <p className="mt-0.5 text-sm text-slate-500">To anyone in the team, also people who are not on the case.</p>
      </div>
      <Card className="w-full max-w-2xl">
        <WorkForm work={{ id: null, caseId, noCase: false, title: "", details: "", to: "", due: addDays(today, 3) }} cases={cases} people={people.filter((p) => p.id !== me.id)} cancel={back} from={place} today={today} />
      </Card>
    </AppShell>
  );
}
