import Link from "next/link";
import { btnMain, btnSmall } from "@/components/buttons";
import { AppShell, Bar, Card, TodayTabs } from "@/components/app-shell";
import { Flash } from "@/components/flash";
import { getMe, isViewer, seesAll } from "@/lib/auth";
import { addDays, cycleOf, fmtDate, fmtLongDate, fmtMonth, hourBangkok, todayBangkok } from "@/lib/dates";
import { fmtPoints } from "@/lib/money";
import { loadNeeds, type Need } from "@/lib/needs";
import { loadWorkload, personLoad, type Workload } from "@/lib/workload";
import { Empty } from "@/components/messages";
import { Pill } from "@/components/pill";
import { aboutCase, dueText, isOpen, type SentWork, WORK } from "../sent/shared";
import { Submit } from "@/components/submit";
import { readNotice } from "../team/actions";
import { loadCompany, loadMine } from "./data";
import { type Todo, TodoList } from "./todo-list";

const COMING = 7; // days ahead

// Today: what this person has to do now. It takes the place of the staff dashboard, Reminders and Approvals in the menu.
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  const sp = await searchParams;
  const today = todayBangkok();
  const all = seesAll(me);
  const viewer = isViewer(me);
  const cycle = cycleOf(today);
  const h = hourBangkok();
  const greeting = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const [load, needs, mine, company, staffRes, newRes, sentRes, noticeRes] = await Promise.all([
    loadWorkload(sb, today),
    loadNeeds(),
    all ? null : loadMine(sb, me.id, cycle),
    all ? null : loadCompany(sb, cycle),
    sb.from("staff").select("id, codename"),
    viewer ? { data: [] } : sb.rpc("new_work_replies"),
    viewer ? { data: [] } : sb.from("sent_work").select(WORK).eq("from_id", me.id),
    all ? { data: [] } : sb.rpc("unread_notices"),
  ]);
  const who = new Map((staffRes.data ?? []).map((x) => [x.id as string, x.codename as string]));

  // My tasks and the work I accepted, by date. Work I have not accepted yet stays in Sent to you, whatever its date.
  const tasks: (Todo & { day: string })[] = load.tasks.filter((t) => t.assigned_to === me.id).map((t) => ({
    key: `t${t.id}`, kind: "task", id: t.id, title: t.title, sub: `${t.case.student.codename} · ${load.taskLine(t)}`, href: `/cases/${t.case.id}`,
    day: t.due_date, due: dueText(t.due_date, today), late: t.due_date < today, caseId: t.case.id, student: t.case.student.codename,
  }));
  const toMe = load.work.filter((w) => w.to_id === me.id);
  const workItem = (w: SentWork): Todo & { day: string } => ({
    key: `w${w.id}`, kind: "work", id: w.id, title: w.title, sub: `From ${who.get(w.from_id)} · ${aboutCase(w)}`, href: `/sent/${w.id}`,
    day: w.due_date, due: dueText(w.due_date, today), late: w.due_date < today, caseId: null, student: w.case?.student.codename ?? null, fresh: !w.accepted_at,
  });
  const mineNow = [...tasks, ...toMe.filter((w) => w.accepted_at).map(workItem)].sort((a, b) => a.day.localeCompare(b.day));
  const late = mineNow.filter((t) => t.day < today);
  const now = mineNow.filter((t) => t.day === today);
  const coming = tasks.filter((t) => t.day > today && t.day <= addDays(today, COMING));
  const sentToMe = [...toMe.filter((w) => !w.accepted_at), ...toMe.filter((w) => w.accepted_at && w.due_date > today)].map(workItem);

  const sent = (sentRes.data ?? []) as unknown as SentWork[];
  const works = new Map([...load.work, ...sent].map((w) => [w.id, w as SentWork]));
  const news = ((newRes.data ?? []) as { work_id: string; kind: string; by_id: string; at: string }[]).sort((a, b) => b.at.localeCompare(a.at));
  const missing = news.filter((n) => !works.has(n.work_id)).map((n) => n.work_id); // finished work that was sent to me
  if (missing.length) for (const w of ((await sb.from("sent_work").select(WORK).in("id", missing)).data ?? []) as unknown as SentWork[]) works.set(w.id, w);

  const mineLoad = personLoad(load, me.id, today);
  const block = (title: string, items: Todo[], tone: "late" | "plain", empty?: string) => (items.length > 0 || empty) && (
    <Card title={title} right={items.length ? <Count n={items.length} late={tone === "late"} /> : undefined}><TodoList items={items} today={today} empty={empty} /></Card>
  );

  const work = (
    <>
      {block("Late", late, "late")}
      {block("Today", now, "plain", all ? undefined : late.length ? "Nothing more for today." : "Nothing late or due today.")}
      {block("Sent to you", sentToMe, "plain")}
      {news.length > 0 && (
        <Card title="New replies" right={<Count n={news.length} />}>
          {news.map((n) => {
            const w = works.get(n.work_id);
            return w && (
              <Link key={n.work_id} href={`/sent/${n.work_id}`} className="flex items-center gap-3 border-b border-slate-100 py-3 text-sm last:border-0 hover:bg-slate-50">
                <span className="min-w-0 flex-1"><span className="block font-medium">{w.title}</span>
                  <span className="block text-[13px] text-slate-500">{who.get(n.by_id) ?? "Someone"} {REPLY[n.kind] ?? "replied"} · {aboutCase(w)}</span></span>
                <span className="text-[13px] text-slate-500">{timeOf(n.at, today)}</span>
              </Link>
            );
          })}
        </Card>
      )}
      {coming.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white px-5 py-3.5">
          <summary className="cursor-pointer text-sm font-medium text-navy">Coming up in the next {COMING} days ({coming.length})</summary>
          <div className="mt-2"><TodoList items={coming} today={today} /></div>
        </details>
      )}
    </>
  );
  const weekAgo = addDays(today, -7);
  const youSent = !viewer && (
    <Card title="You sent">
      <Row label="Waiting to be accepted" value={sent.filter((w) => isOpen(w) && !w.accepted_at).length} />
      <Row label="Being done" value={sent.filter((w) => isOpen(w) && w.accepted_at).length} />
      <Row label="Done in the last 7 days" value={sent.filter((w) => w.done_at && w.done_at.slice(0, 10) >= weekAgo).length} last />
      <p className="mt-2 text-sm"><Link href="/sent" className="text-navy hover:underline">See all</Link></p>
    </Card>
  );

  return (
    <AppShell active="/dashboard">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Today</h1>
          <p className="mt-1 text-sm text-slate-500">{greeting}, {me.codename} · {fmtLongDate(today)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!viewer && <Link href="/sent/new" className={btnMain}>+ Send work</Link>}
          <TodayTabs active="/dashboard" />
        </div>
      </div>
      <Flash ok={sp.ok} err={sp.err} />
      {((noticeRes.data ?? []) as { id: string; body: string; created_at: string; created_by: string | null }[]).map((n) => (
        <section key={n.id} aria-label="Notice" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-navy/30 bg-navy-50 px-5 py-4">
          <div className="min-w-0 flex-[1_1_300px]">
            <span className="text-[13px] text-slate-500">Notice{n.created_by && who.has(n.created_by) ? ` from ${who.get(n.created_by)}` : ""} · {timeOf(n.created_at, today)}</span>
            <p className="mt-0.5 text-sm font-medium break-words whitespace-pre-wrap text-slate-900">{n.body}</p>
          </div>
          <form action={readNotice}><input type="hidden" name="id" value={n.id} /><Submit>I have read this</Submit></form>
        </section>
      ))}

      {all ? (
        <>
          <Needs needs={needs} viewer={viewer} />
          {work}
          <Team load={load} today={today} />
          {youSent}
        </>
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[3_1_520px] flex-col gap-6">{work}</div>
          <aside className="flex min-w-0 flex-[2_1_300px] flex-col gap-6">
            <Card title="Your cases">
              <Row label="No next step" value={mineLoad.noNext} />
              <Row label="No update for 14 days" value={mineLoad.quiet} last />
              <p className="mt-2 text-sm"><Link href="/reminders" className="text-navy hover:underline">Open list</Link></p>
            </Card>
            {youSent}
            {mine && company && <Numbers mine={mine} company={company} cycle={cycle.label} />}
          </aside>
        </div>
      )}
    </AppShell>
  );
}

const REPLY: Record<string, string> = { more_time: "asks for more time", new_date: "changed the date", passed: "passed it on", done: "marked it as done", reopened: "opened it again", cancelled: "cancelled it" };
const timeOf = (ts: string, today: string) => {
  const p = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", ...o }).format(new Date(ts));
  const day = p({ year: "numeric", month: "2-digit", day: "2-digit" });
  return day === today ? p({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : fmtDate(day);
};

const Count = ({ n, late = false }: { n: number; late?: boolean }) => <Pill tone={late ? "red" : "blue"}>{n}</Pill>;
const TONES = { late: "red", wait: "yellow", plain: "blue" } as const;

function Needs({ needs, viewer }: { needs: Need[]; viewer: boolean }) {
  return (
    <Card title={viewer ? "Waiting for Admin" : "Needs you"} sub="Most urgent first. A line goes away when it is done." right={needs.length ? <Count n={needs.length} /> : undefined}>
      {needs.length === 0 && <Empty>Nothing is waiting.</Empty>}
      <ul className="flex flex-col">
        {needs.map((n) => (
          <li key={n.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 py-3 text-sm last:border-0">
            <div className="min-w-0 flex-[1_1_280px]"><div className="font-medium text-slate-900">{n.what}</div><div className="text-[13px] text-slate-500">{n.about}</div></div>
            <Pill tone={TONES[n.tone]}>{n.pill}</Pill>
            <Link href={n.href} className={`${btnSmall} ml-auto md:w-32`}>{n.button}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Team({ load, today }: { load: Workload; today: string }) {
  const th = "border-b border-slate-200 px-2 sm:px-3 py-2 text-xs font-semibold tracking-wide text-slate-500 uppercase";
  const td = "border-b border-slate-100 px-2 sm:px-3 py-2.5";
  const ph = <span className="sr-only">List</span>;
  return (
    <Card title="Team work" sub="One line for each person. Red is only for work past its date.">
      {/* On a phone: one line for each person. */}
      <div className="flex flex-col md:hidden">
        {load.staff.map((s) => {
          const p = personLoad(load, s.id, today);
          return (
            <Link key={s.id} href={`/reminders?staff=${s.id}`} className="flex items-center justify-between gap-3 border-b border-slate-100 py-3 text-sm last:border-0">
              <span className="min-w-0"><span className="block font-medium text-navy">{s.codename}</span>
                <span className="block text-[13px] text-slate-500">{p.noNext} no next step · {p.quiet} no update for 14 days</span></span>
              {p.late > 0 && <Pill tone="red">{p.late} late</Pill>}
            </Link>
          );
        })}
      </div>
      <div className="relative hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-sm">
          <thead><tr className="text-left"><th className={th}>Staff</th><th className={th}>Late</th><th className={th}>No next step</th><th className={th}>No update for 14 days</th><th className={th}>{ph}</th></tr></thead>
          <tbody>
            {load.staff.map((s) => {
              const p = personLoad(load, s.id, today);
              return (
                <tr key={s.id}>
                  <th scope="row" className={`${td} text-left font-medium`}>{s.codename}</th>
                  <td className={td}>{p.late ? <Count n={p.late} late /> : <span className="text-slate-400">0</span>}</td>
                  <td className={td}>{p.noNext || <span className="text-slate-400">0</span>}</td>
                  <td className={td}>{p.quiet || <span className="text-slate-400">0</span>}</td>
                  <td className={`${td} text-right`}><Link href={`/reminders?staff=${s.id}`} aria-label={`Open list of ${s.codename}`} className="text-[13px] whitespace-nowrap text-navy hover:underline">Open list</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

type Mine = Awaited<ReturnType<typeof loadMine>>;

// Points and cases of the person, and the company so far.
function Numbers({ mine, company, cycle }: { mine: Mine; company: Awaited<ReturnType<typeof loadCompany>>; cycle: string }) {
  const pct = mine.kpi ? (mine.points / mine.kpi) * 100 : 0;
  const max = Math.max(1, ...mine.stages.map((s) => s.n));
  return (
    <>
      {mine.waiting.length > 0 && (
        <Card title="Waiting for Admin">
          {mine.waiting.map((w) => (
            <Link key={w.id} href={`/cases/${w.case.id}`} className="block border-b border-slate-100 py-2 text-sm last:border-0">
              {w.case.student.codename} · {w.case.category.name_en} · {fmtMonth(w.case.intake)}
              <span className="block text-[13px] text-slate-500">Sent for approval on {fmtDate(w.date)}</span>
            </Link>
          ))}
        </Card>
      )}
      <Card title="My points" sub={`${cycle}, counted when the student enrols`}>
        {mine.pointsByService.length === 0 ? <Empty>No points yet in this cycle.</Empty> : mine.pointsByService.map((p) => <Row key={p.name} label={p.name} value={fmtPoints(p.pts)} />)}
        {mine.kpi ? (
          <div className="flex flex-col gap-1.5 pt-3">
            <div className="flex justify-between text-sm font-semibold"><span className="text-navy">Me: {fmtPoints(mine.points)} of KPI {fmtPoints(mine.kpi)}</span><span className="text-brand-red">{fmtPoints(Math.max(0, mine.kpi - mine.points))} to go</span></div>
            <Bar pct={pct} />
            <span className="text-[13px] text-slate-500">{Math.round(pct)}% of my KPI</span>
          </div>
        ) : null}
      </Card>
      <Card title="My cases by stage" sub={`${mine.activeCases} active ${mine.activeCases === 1 ? "case" : "cases"}`}>
        {mine.stages.length === 0 ? <Empty>No active cases.</Empty> : (
          <div className="flex flex-col gap-2.5">
            {mine.stages.map((s) => (
              <div key={s.name} className="flex items-center gap-2.5 text-sm">
                <span className="w-28 flex-none truncate">{s.name}</span><div className="flex-1"><Bar pct={(s.n / max) * 100} /></div><span className="w-6 text-right font-semibold">{s.n}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="APSthai so far" sub={`${cycle}, whole company`}>
        <Row label="Successful cases" value={company.successful} />
        <Row label="Active cases" value={company.active} />
        <Row label="Team points" value={fmtPoints(mine.teamPoints)} last />
      </Card>
    </>
  );
}

function Row({ label, value, last }: { label: string; value: string | number; last?: boolean }) {
  return <div className={`flex justify-between py-2 text-sm ${last ? "" : "border-b border-slate-100"}`}><span>{label}</span><span className="font-semibold">{value}</span></div>;
}
