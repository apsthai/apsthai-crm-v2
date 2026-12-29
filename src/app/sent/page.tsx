import Link from "next/link";
import { redirect } from "next/navigation";
import { btnMain } from "@/components/buttons";
import { AppShell, Card } from "@/components/app-shell";
import { getMe, isViewer } from "@/lib/auth";
import { todayBangkok } from "@/lib/dates";
import { Flash } from "@/components/flash";
import { aboutCase, dueText, isOpen, type SentWork, WORK, workHref, workState } from "./shared";

const VIEWS = [["you", "You sent"], ["to", "Sent to you"], ["all", "Everyone"]] as const;

// All the work that was sent, open first. Admin can also see everyone's.
export default async function SentPage({ searchParams }: { searchParams: Promise<{ v?: string; ok?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (isViewer(me)) redirect("/dashboard");
  const sp = await searchParams;
  const views = VIEWS.filter(([k]) => k !== "all" || me.role === "admin");
  const v = views.find(([k]) => k === sp.v)?.[0] ?? "you";
  const today = todayBangkok();
  const base = sb.from("sent_work").select(WORK).order("created_at", { ascending: false }).limit(200);
  const [res, staff] = await Promise.all([v === "you" ? base.eq("from_id", me.id) : v === "to" ? base.eq("to_id", me.id) : base, sb.from("staff").select("id, codename")]);
  if (res.error) throw new Error(res.error.message);
  const who = new Map((staff.data ?? []).map((x) => [x.id as string, x.codename as string]));
  const rows = (res.data ?? []) as unknown as SentWork[];
  const open = rows.filter(isOpen).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const list = (items: SentWork[], empty: string) => items.length === 0 ? <p className="py-2 text-sm text-slate-400">{empty}</p> : (
    <div className="flex flex-col">
      {items.map((w) => {
        const [state, look] = workState(w);
        const late = isOpen(w) && w.due_date < today;
        return (
          <Link key={w.id} href={workHref(w.id, v)} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-100 py-3 text-sm last:border-0 hover:bg-slate-50">
            <span className="min-w-0 flex-[1_1_260px]"><span className="font-medium text-slate-900">{w.title}</span>
              <span className="block text-[13px] text-slate-500">{who.get(w.from_id)} to {who.get(w.to_id)} · {aboutCase(w)}</span></span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${look}`}>{state}</span>
            {isOpen(w) && <span className={`w-24 text-right text-[13px] ${late ? "font-semibold text-brand-red" : "text-slate-500"}`}>{dueText(w.due_date, today)}</span>}
          </Link>
        );
      })}
    </div>
  );
  return (
    <AppShell active="/sent">
      <Link href="/dashboard" className="text-sm text-navy hover:underline">← Today</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Sent work</h1>
        <Link href="/sent/new?from=you" className={btnMain}>+ Send work</Link>
      </div>
      <Flash ok={sp.ok} />
      <nav aria-label="Whose work" className="flex flex-wrap gap-1 self-start rounded-lg bg-slate-200 p-1 text-sm">
        {views.map(([k, l]) => <Link key={k} href={`/sent?v=${k}`} aria-current={v === k ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${v === k ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{l}</Link>)}
      </nav>
      <Card title={`Open (${open.length})`}>{list(open, "Nothing open.")}</Card>
      <Card title="Finished" sub="Done or cancelled, newest first.">{list(rows.filter((w) => !isOpen(w)), "Nothing finished yet.")}</Card>
    </AppShell>
  );
}
