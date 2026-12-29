import Link from "next/link";
import { btnSmall } from "@/components/buttons";
import { Card } from "@/components/app-shell";
import { Empty } from "@/components/messages";
import { Pill } from "@/components/pill";
import { dueText, isOpen, type SentWork, workHref, workState } from "./shared";

// Work sent about one case, on the case page: open work first, then the latest finished work. Older finished work is under a fold.
const SHOWN = 3;

export function SentWorkCard({ rows, caseId, who, today }: { rows: SentWork[]; caseId: string; who: Map<string, string>; today: string }) {
  const open = rows.filter(isOpen).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const at = (w: SentWork) => w.done_at ?? w.cancelled_at ?? "";
  const done = rows.filter((w) => !isOpen(w)).sort((a, b) => at(b).localeCompare(at(a)));
  const line = (w: SentWork) => {
    const [state, look] = workState(w);
    return (
      <Link key={w.id} href={workHref(w.id, "case")} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 py-2.5 text-sm last:border-0 hover:bg-slate-50">
        <span className="min-w-0 flex-[1_1_220px]"><span className="font-medium text-navy">{w.title}</span><span className="block text-[13px] text-slate-500">{who.get(w.from_id)} to {who.get(w.to_id)}</span></span>
        <Pill tone={look}>{state}</Pill>
        {isOpen(w) && <span className={`text-[13px] ${w.due_date < today ? "font-semibold text-brand-red" : "text-slate-500"}`}>{dueText(w.due_date, today)}</span>}
      </Link>
    );
  };
  return (
    <Card title="Sent work" sub="Work about this case that somebody sent to somebody."
      right={<Link href={`/sent/new?case=${caseId}`} data-edit className={btnSmall}>+ Send work</Link>}>
      {rows.length === 0 && <Empty>No sent work here for you to see.</Empty>}
      {open.map(line)}
      {done.slice(0, SHOWN).map(line)}
      {done.length > SHOWN && <details className="mt-1 text-sm"><summary className="cursor-pointer py-1 text-[13px] text-navy">Older finished work ({done.length - SHOWN})</summary>{done.slice(SHOWN).map(line)}</details>}
    </Card>
  );
}
