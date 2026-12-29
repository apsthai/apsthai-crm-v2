import Link from "next/link";
import { redirect } from "next/navigation";
import { btn, btnMain, btnSmall, formEnd } from "@/components/buttons";
import { AppShell, Card, Tile, TodayTabs } from "@/components/app-shell";
import { DeleteButton } from "@/components/delete-button";
import { Field, inputCls } from "@/components/fields";
import { Flash } from "@/components/flash";
import { Submit } from "@/components/submit";
import { getMe, notLeft } from "@/lib/auth";
import { addDays, daysBetween, fmtDate, todayBangkok } from "@/lib/dates";
import { loadWorkload, personLoad } from "@/lib/workload";
import { Empty } from "@/components/messages";
import { Pill } from "@/components/pill";
import { deleteNotice, saveNotice } from "./actions";

const DAYS = 7; // the same for everybody: some people work Saturday and Sunday and are off on two other days (owner, 29 Dec 2026)
const bkk = (ts: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", ...o }).format(new Date(ts));
const dayOf = (ts: string) => bkk(ts, { year: "numeric", month: "2-digit", day: "2-digit" });
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

// Who uses the CRM and what is left to do. Admin only. Shows days opened and work left, not hours or clicks.
export default async function TeamPage({ searchParams }: { searchParams: Promise<{ notice?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (me.role !== "admin") redirect("/dashboard");
  const sp = await searchParams;
  const today = todayBangkok();
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const [staffRes, daysRes, sentRes, noticeRes, load] = await Promise.all([
    sb.from("staff").select("id, codename, employment, created_at").eq("active", true).eq("role", "staff").not("auth_user_id", "is", null).or(notLeft(today)).order("codename"),
    sb.from("staff_days").select("staff_id, day, last_at").order("day", { ascending: false }),
    sb.from("sent_work").select("created_at").gte("created_at", `${addDays(monday, -7)}T00:00:00+07:00`),
    sb.from("notices").select("id, body, created_at, reads:notice_reads(staff_id)").order("created_at", { ascending: false }),
    loadWorkload(sb, today),
  ]);
  for (const r of [staffRes, daysRes, sentRes, noticeRes]) if (r.error) throw new Error(r.error.message);
  const team = (staffRes.data ?? []) as { id: string; codename: string; employment: string; created_at: string }[];
  const days = (daysRes.data ?? []) as { staff_id: string; day: string; last_at: string }[];
  const notices = (noticeRes.data ?? []) as { id: string; body: string; created_at: string; reads: { staff_id: string }[] }[];

  // The last 7 days, today included. Before the counting started there is nothing to count.
  const since = days.reduce((a, d) => (d.day < a ? d.day : a), today);
  const lastDays: string[] = [];
  for (let d = today; lastDays.length < DAYS && d >= since; d = addDays(d, -1)) lastDays.push(d);

  // People a notice was meant for: who already had a place in the team when it was sent.
  const meant = (n: { created_at: string }) => team.filter((s) => s.created_at <= n.created_at);
  const hasRead = (n: { reads: { staff_id: string }[] }, id: string) => n.reads.some((r) => r.staff_id === id);
  const latest = notices[0];
  const unread = latest ? meant(latest).filter((s) => !hasRead(latest, s.id)) : [];

  const rows = team.map((s) => {
    const mine = days.filter((d) => d.staff_id === s.id);
    const last = mine[0];
    const ago = last ? daysBetween(last.day, today) : null;
    return { ...s, ...personLoad(load, s.id, today), ago,
      last: !last ? "Not yet" : ago === 0 ? `Today, ${bkk(last.last_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}` : ago === 1 ? "Yesterday" : `${ago} days ago`,
      used: lastDays.filter((d) => mine.some((m) => m.day === d)).length,
      notice: !latest || !meant(latest).includes(s) ? "-" : hasRead(latest, s.id) ? "Read" : "Not yet" };
  });
  const late = rows.reduce((a, r) => a + r.late, 0);
  const most = Math.max(0, ...rows.map((r) => r.late));
  const sent = (sentRes.data ?? []).map((w) => dayOf(w.created_at as string));
  const thisWeek = sent.filter((d) => d >= monday).length;
  const editing = notices.find((n) => n.id === sp.notice);
  const noticeForm = (n?: { id: string; body: string }) => (
    <form key={n?.id ?? "new"} action={saveNotice} className="my-3 flex w-full flex-col gap-3 rounded-lg bg-slate-50 p-3">
      {n && <input type="hidden" name="id" value={n.id} />}
      <Field label={n ? "Edit notice" : "New notice"}><textarea name="body" required rows={2} maxLength={500} defaultValue={n?.body} placeholder="What the team needs to know" className={inputCls} /></Field>
      <div className={formEnd}><Link href="/team" scroll={false} className={btn}>Cancel</Link><Submit>{n ? "Save changes" : "Send notice"}</Submit></div>
    </form>
  );

  const lastPill = (r: (typeof rows)[number]) => <Pill tone={r.ago === 0 ? "green" : r.ago !== null && r.ago <= 3 ? "blue" : "yellow"}>{r.last}</Pill>;
  const th = "border-b border-slate-200 px-3 py-2 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase";
  const td = "border-b border-slate-100 px-3 py-2.5";
  return (
    <AppShell active="/team">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Team usage</h1>
          <p className="mt-1 text-sm text-slate-500">Only Admin sees this page.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/team?notice=new#notices" className={btnMain}>+ Add notice</Link>
          <TodayTabs active="/team" />
        </div>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="flex flex-wrap gap-3">
        <Tile label="Opened the CRM today" value={`${rows.filter((r) => r.ago === 0).length} of ${team.length}`} sub="Everyone in the team with a login" />
        <Tile label="Work sent in the CRM this week" value={String(thisWeek)} sub={`${sent.length - thisWeek} in the week before`} />
        <Tile label="Late work" value={String(late)} sub={late > 1 && most > 1 ? `${most} of it with one person` : "Tasks and sent work past their date"} tone={late ? "red" : "ink"} />
        <Tile label="Latest notice not read" value={String(unread.length)} sub={unread.length ? unread.map((s) => s.codename).join(", ") : latest ? "Everyone has read it" : "No notice yet"} />
      </div>

      <Card>
        <div className="flex flex-col md:hidden">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-col gap-1.5 border-b border-slate-100 py-3 text-sm">
              <span className="flex items-center justify-between gap-3"><Link href={`/reminders?staff=${r.id}`} className="font-semibold text-navy hover:underline">{r.codename}</Link>{lastPill(r)}</span>
              <span className="text-[13px] text-slate-600">Used {r.used} of {lastDays.length} days · {r.open} open · <span className={r.late ? "font-semibold text-brand-red" : ""}>{r.late} late</span>{r.notice !== "-" && ` · notice: ${r.notice.toLowerCase()}`}</span>
            </div>
          ))}
        </div>
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead><tr><th className={th}>Name</th><th className={th}>Last opened</th><th className={th}>Days used, last {DAYS} days</th><th className={th}>Open work</th><th className={th}>Late</th><th className={th}>Latest notice</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={td}><Link href={`/reminders?staff=${r.id}`} className="font-semibold text-navy hover:underline">{r.codename}</Link><div className="text-[13px] text-slate-500">{r.employment === "part_time" ? "Part-time" : "Full-time"}</div></td>
                  <td className={td}>{lastPill(r)}</td>
                  <td className={td}>{r.used} of {lastDays.length}</td>
                  <td className={td}>{r.open}</td>
                  <td className={`${td} ${r.late ? "font-semibold text-brand-red" : ""}`}>{r.late}</td>
                  <td className={td}>{r.notice}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[13px] text-slate-500">Shows days opened and work left, not hours or clicks. {days.length ? `Counted since ${fmtDate(since)}. ` : ""}Someone who works 5 days a week reaches 5 of 7.</p>
      </Card>

      <section id="notices">
        <Card title="Notices" sub="A notice stays on everyone's Today until they press I have read this.">
          {sp.notice === "new" && noticeForm()}
          {notices.length === 0 ? <Empty>No notices yet.</Empty> : (
            <div className="flex flex-col">
              {notices.map((n) => (
                <div key={n.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 py-3 text-sm last:border-0">
                  <p className="min-w-0 flex-[1_1_300px] break-words whitespace-pre-wrap">{n.body}</p>
                  <span className="text-[13px] text-slate-500">{fmtDate(dayOf(n.created_at))}</span>
                  <span className="text-[13px] text-slate-500">Read by {meant(n).filter((s) => hasRead(n, s.id)).length} of {meant(n).length}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Link href={`/team?notice=${n.id}`} scroll={false} aria-label={`Edit: ${n.body}`} className={btnSmall}>Edit</Link>
                    <DeleteButton action={deleteNotice} fields={{ id: n.id }} question="Delete this notice?" small />
                  </span>
                  {editing?.id === n.id && noticeForm(n)}
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>
    </AppShell>
  );
}
