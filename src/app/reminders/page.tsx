import Link from "next/link";
import { AppShell, Card, Tile } from "@/components/app-shell";
import { DatePick } from "@/components/date-pick";
import { inputCls } from "@/components/fields";
import { Flash } from "@/components/flash";
import { Submit } from "@/components/submit";
import { getMe, isViewer, seesAll } from "@/lib/auth";
import { addDays, daysBetween, fmtDate, todayBangkok } from "@/lib/dates";
import { loadWorkload, type OpenTask, QUIET_DAYS } from "@/lib/workload";
import { aboutCase, dueText, workState } from "../sent/shared";
import { addNextTask, doneTask, moveTask } from "./actions";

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

  const taskList = (rows: OpenTask[], empty: string) => {
    if (!rows.length) return <p className="py-2 text-sm text-slate-400">{empty}</p>;
    return (
      <div className="flex flex-col">
        {rows.map((t) => {
          const d = daysBetween(t.due_date, today);
          const label = d > 0 ? `${d} ${d === 1 ? "day" : "days"} late` : d === 0 ? "Today" : fmtDate(t.due_date);
          return (
            <div key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 py-3 text-sm">
              <form action={doneTask} className="contents">
                {hidden}<input type="hidden" name="task_id" value={t.id} />
                <button type="submit" aria-label={`Mark "${t.title}" as done`} title="Mark as done"
                  className="flex size-5 flex-none items-center justify-center rounded border border-slate-400 bg-white text-xs hover:border-navy" />
              </form>
              <div className="min-w-0 flex-[1_1_260px]">
                <div className="font-medium">{t.title}</div>
                <div className="text-[13px] text-slate-500">
                  <Link href={`/cases/${t.case.id}`} className="text-navy hover:underline">{t.case.student.codename}</Link> · {load.taskLine(t)}
                </div>
              </div>
              <span className={`rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${d > 0 ? "bg-red-50 text-brand-red" : d === 0 ? "bg-navy-50 text-navy" : "text-slate-500"}`}>{label}</span>
              {d > LATE_FOR_ADMIN && <span className="rounded-md bg-brand-red px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-white">Over a week · Admin sees it</span>}
              {!scope && <span className="w-16 text-[13px] text-slate-500">{t.assigned_to ? who.get(t.assigned_to) ?? "" : ""}</span>}
              <div className="flex gap-1.5">
                {[[1, "+1 day"], [7, "+1 week"]].map(([days, text]) => (
                  <form key={days} action={moveTask}>
                    {hidden}<input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="days" value={days} />
                    <button type="submit" data-edit title={`Move to ${fmtDate(addDays(today, Number(days)))}`}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-navy hover:border-navy">{text}</button>
                  </form>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <AppShell active="/reminders">
      <Link href="/dashboard" className="self-start text-sm text-navy hover:underline">← Today</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Reminders</h1>
          <p className="mt-1 text-sm text-slate-500">
            {scope ? (scope === me.id ? "Your tasks and cases" : `Tasks and cases of ${who.get(scope)}`) : "Everyone's tasks and cases"} · every active case should have a next task with a due date
          </p>
        </div>
        {all && (
          <form action="/reminders" className="flex items-center gap-2 text-sm">
            <select name="staff" defaultValue={scope ?? ""} aria-label="Staff" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              <option value="">Everyone</option>
              {staff.map((x) => <option key={x.id} value={x.id}>{x.codename}</option>)}
            </select>
            <button className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-navy">Show</button>
          </form>
        )}
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="flex flex-wrap gap-3">
        <Tile label="Late" value={String(late.length + sentLate)} sub={veryLate.length ? `${veryLate.length} over a week` : "Past the due date"} tone={late.length + sentLate ? "red" : "ink"} />
        <Tile label="Due today" value={String(dueToday.length)} sub={`${next.length} more in the next 7 days`} tone={dueToday.length ? "navy" : "ink"} />
        <Tile label="No next step" value={String(noNext.length)} sub="Active cases with no open task" tone={noNext.length ? "red" : "ink"} />
        <Tile label={`Untouched ${QUIET_DAYS} days`} value={String(quiet.length)} sub="Active cases with no update" />
      </div>

      <Card title="Late and today" sub="Oldest first. Tick when done, or move it if it has to wait.">
        {taskList([...late, ...dueToday], "Nothing late or due today.")}
      </Card>

      {!isViewer(me) && sent.length > 0 && (
        <Card title="Sent work" sub={scope === me.id ? "Work that somebody sent to you." : "Work that somebody sent to them."}>
          {sent.map((w) => (
            <Link key={w.id} href={`/sent/${w.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-100 py-3 text-sm last:border-0 hover:bg-slate-50">
              <span className="min-w-0 flex-[1_1_260px]"><span className="font-medium">{w.title}</span><span className="block text-[13px] text-slate-500">{scope ? "" : `To ${who.get(w.to_id) ?? "someone"} · `}{aboutCase(w)}</span></span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${workState(w)[1]}`}>{workState(w)[0]}</span>
              <span className={`text-[13px] ${w.late ? "font-semibold text-brand-red" : "text-slate-500"}`}>{dueText(w.due_date, today)}</span>
            </Link>
          ))}
        </Card>
      )}

      <Card title="No next step" sub="Add what happens next and when, so the case does not get forgotten.">
        {noNext.length === 0 ? <p className="py-2 text-sm text-slate-400">Every active case has a next task.</p> : (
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
                  <input name="title" placeholder="Next step, e.g. Call parent about deposit" aria-label={`Next step for ${c.student.codename}`} className={`${inputCls} flex-[1_1_220px] !w-auto`} />
                  <DatePick name="due_date" defaultValue={addDays(today, 3)} label="Due date" />
                  {all ? (
                    <select name="assigned_to" aria-label="Who does it" defaultValue={people[0] ?? ""} className={`${inputCls} !w-auto`}>
                      {people.map((sid) => <option key={sid} value={sid}>{who.get(sid) ?? "Staff"}</option>)}
                    </select>
                  ) : <input type="hidden" name="assigned_to" value={me.id} />}
                  <Submit>Add</Submit>
                </form>
              );
            })}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-start gap-6">
        <Card title="Coming up, next 7 days" className="flex-[3_1_520px]">
          {taskList(next, "Nothing in the next 7 days.")}
        </Card>
        <Card title={`Untouched for ${QUIET_DAYS} days`} sub="No stage update or edit. Worth a call or a note." className="flex-[2_1_320px]">
          {quiet.length === 0 ? <p className="py-2 text-sm text-slate-400">Every active case was touched in the last {QUIET_DAYS} days.</p> : (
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
