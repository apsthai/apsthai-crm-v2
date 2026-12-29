import Link from "next/link";
import { AppShell, Card, Tile } from "@/components/app-shell";
import { AutoSubmit } from "@/components/auto-submit";
import { inputCls } from "@/components/fields";
import { Flash } from "@/components/flash";
import { Empty } from "@/components/messages";
import { Pill } from "@/components/pill";
import { getMe, isViewer, seesAll } from "@/lib/auth";
import { addDays, daysBetween, fmtDate, todayBangkok } from "@/lib/dates";
import { loadWorkload, type OpenTask, QUIET_DAYS } from "@/lib/workload";
import { aboutCase, dueText, workHref, workState } from "../sent/shared";
import { type Todo, TodoList } from "../dashboard/todo-list";
import { addNextTask } from "./actions";
import { AddStep } from "./add-step";

// Reminders (owner-approved idea, 23 Nov 2026): tasks by due date, active cases with no next step, cases left untouched.
// Staff see their own; admin and viewer see everyone or one person. A task more than 7 days late is flagged for Admin.
const LATE_FOR_ADMIN = 7;

export default async function RemindersPage({ searchParams }: { searchParams: Promise<{ staff?: string; ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const { supabase: sb, me } = await getMe();
  const all = seesAll(me);
  const today = todayBangkok();
  const soon = addDays(today, 7);

  const load = await loadWorkload(sb, today);
  const staff = load.staff;
  const who = new Map(staff.map((x) => [x.id, x.codename]));
  // Whose reminders: staff always their own; admin and viewer everyone, or one person.
  const scope = all ? (staff.some((x) => x.id === sp.staff) ? sp.staff! : null) : me.id;

  const tasks = load.tasks.filter((t) => t.due_date <= soon && (!scope || t.assigned_to === scope));
  const late = tasks.filter((t) => t.due_date < today);
  const dueToday = tasks.filter((t) => t.due_date === today);
  const next = tasks.filter((t) => t.due_date > today);
  const veryLate = late.filter((t) => daysBetween(t.due_date, today) > LATE_FOR_ADMIN);
  const sent = load.work.filter((w) => !scope || w.to_id === scope);
  const sentLate = sent.filter((w) => w.late).length;

  const myCases = load.cases.filter((c) => !scope || c.staff.includes(scope));
  const noNext = myCases.filter((c) => c.noNext);
  const quiet = myCases.filter((c) => c.quietDays >= QUIET_DAYS).sort((a, b) => a.touched.localeCompare(b.touched));

  const hidden = <><input type="hidden" name="staff" value={all && scope ? scope : ""} /></>;

  const todos = (rows: OpenTask[]): Todo[] => rows.map((t) => {
    const d = daysBetween(t.due_date, today);
    return {
      key: `t${t.id}`, kind: "task", id: t.id, title: t.title, href: `/cases/${t.case.id}`, caseId: t.case.id, student: t.case.student.codename, to: t.assigned_to,
      sub: [t.case.student.codename, load.taskLine(t), !scope && t.assigned_to ? who.get(t.assigned_to) : ""].filter(Boolean).join(" · "),
      due: dueText(t.due_date, today), late: d > 0, note: d > LATE_FOR_ADMIN ? "Over a week · Admin sees it" : undefined,
    };
  });

  return (
    <AppShell active="/reminders">
      <Link href="/dashboard" className="self-start text-sm text-navy hover:underline">← Today</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Reminders</h1>
          <p className="mt-1 text-sm text-slate-500">
            {scope ? (scope === me.id ? "Your tasks and cases" : `Tasks and cases of ${who.get(scope)}`) : "Everyone's tasks and cases"} · every active case should have a next step with a due date
          </p>
        </div>
        {all && (
          <AutoSubmit action="/reminders" className="flex items-center gap-2 text-sm">
            <select key={scope} name="staff" defaultValue={scope ?? ""} aria-label="Staff" className={inputCls}>
              <option value="">Everyone</option>
              {staff.map((x) => <option key={x.id} value={x.id}>{x.codename}</option>)}
            </select>
          </AutoSubmit>
        )}
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="flex flex-wrap gap-3">
        <Tile label="Late" value={String(late.length + sentLate)} sub={veryLate.length ? `${veryLate.length} over a week` : "Past the due date"} tone={late.length + sentLate ? "red" : "ink"} />
        <Tile label="Due today" value={String(dueToday.length)} sub={`${next.length} more in the next 7 days`} tone={dueToday.length ? "navy" : "ink"} />
        <Tile label="No next step" value={String(noNext.length)} sub="Active cases with nothing planned" tone={noNext.length ? "red" : "ink"} />
        <Tile label={`No update for ${QUIET_DAYS} days`} value={String(quiet.length)} sub="Active cases, worth a call or a note" />
      </div>

      <Card title="Late and today" sub="Oldest first. Mark it as done, or move it if it has to wait.">
        <TodoList items={todos([...late, ...dueToday])} today={today} empty="Nothing late or due today." move />
      </Card>

      {!isViewer(me) && sent.length > 0 && (
        <Card title="Sent work" sub={scope === me.id ? "Work that somebody sent to you." : "Work that somebody sent to them."}>
          {sent.map((w) => (
            <Link key={w.id} href={workHref(w.id, "reminders")} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-100 py-3 text-sm last:border-0 hover:bg-slate-50">
              <span className="min-w-0 flex-[1_1_260px]"><span className="font-medium">{w.title}</span><span className="block text-[13px] text-slate-500">{scope ? "" : `To ${who.get(w.to_id) ?? "someone"} · `}{aboutCase(w)}</span></span>
              <Pill tone={workState(w)[1]}>{workState(w)[0]}</Pill>
              <span className={`text-[13px] ${w.late ? "font-semibold text-brand-red" : "text-slate-500"}`}>{dueText(w.due_date, today)}</span>
            </Link>
          ))}
        </Card>
      )}

      <Card title="No next step" sub="Add what happens next and when, so the case does not get forgotten.">
        {noNext.length === 0 ? <Empty>Every active case has a next step.</Empty> : (
          <div className="flex flex-col">
            {noNext.map((c) => {
              const people = c.staff;
              return (
                <form key={c.id} action={addNextTask} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 py-3 text-sm">
                  {hidden}<input type="hidden" name="case_id" value={c.id} />
                  <div className="min-w-0 flex-[1_1_220px]">
                    <Link href={`/cases/${c.id}`} className="font-medium text-navy hover:underline">{c.student.codename}</Link>
                    <div className="text-[13px] text-slate-500">{c.line} · last update {fmtDate(c.touched)}</div>
                  </div>
                  <AddStep student={c.student.codename} today={today} people={all ? people.map((id) => ({ id, name: who.get(id) ?? "Staff" })) : [{ id: me.id, name: me.codename }]} />
                </form>
              );
            })}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-start gap-6">
        <Card title="Coming up, next 7 days" className="flex-[3_1_520px]">
          <TodoList items={todos(next)} today={today} empty="Nothing in the next 7 days." move />
        </Card>
        <Card title={`No update for ${QUIET_DAYS} days`} sub="No stage update or edit. Worth a call or a note." className="flex-[2_1_320px]">
          {quiet.length === 0 ? <Empty>Every active case had an update in the last {QUIET_DAYS} days.</Empty> : (
            <div className="flex flex-col">
              {quiet.map((c) => (
                <div key={c.id} className="border-b border-slate-100 py-2.5 text-sm">
                  <Link href={`/cases/${c.id}`} className="font-medium text-navy hover:underline">{c.student.codename}</Link>
                  <div className="text-[13px] text-slate-500">{c.line} · {c.quietDays} days</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
