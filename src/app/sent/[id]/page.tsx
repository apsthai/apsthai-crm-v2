import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { btn, btnSmall } from "@/components/buttons";
import { AppShell, Card } from "@/components/app-shell";
import { DatePick } from "@/components/date-pick";
import { DeleteButton } from "@/components/delete-button";
import { Field, inputCls } from "@/components/fields";
import { Flash } from "@/components/flash";
import { Submit } from "@/components/submit";
import { getMe, isViewer } from "@/lib/auth";
import { caseOptions } from "@/lib/case-options";
import { addDays, fmtDate, todayBangkok } from "@/lib/dates";
import { deleteWork, workStep } from "../actions";
import { MarkSeen, ReplyForm, ReplyRow } from "../replies";
import { aboutCase, backOf, dueText, fromOf, isOpen, type SentWork, WORK, workHref, workPeople, workState } from "../shared";
import { WorkForm } from "../work-form";

type Row = { id: string; kind: string; body: string | null; day: string | null; person_id: string | null; created_at: string; updated_at: string; created_by: string | null };
const when = (ts: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ts));

export default async function WorkPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; from?: string; ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase: sb, me } = await getMe();
  if (isViewer(me)) redirect("/dashboard");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const today = todayBangkok();
  const from = fromOf(sp.from);
  const [res, replyRes, staffRes, people, unread] = await Promise.all([
    sb.from("sent_work").select(WORK).eq("id", id).maybeSingle(),
    sb.from("sent_work_replies").select("id, kind, body, day, person_id, created_at, updated_at, created_by").eq("work_id", id).order("created_at"),
    sb.from("staff").select("id, codename"),
    workPeople(sb, today),
    sb.rpc("new_work_replies"),
  ]);
  if (res.error || replyRes.error) throw new Error((res.error ?? replyRes.error)!.message);
  if (!res.data) notFound();
  const w = res.data as unknown as SentWork;
  const [back, backName] = backOf(from, w.case_id);
  const rows = (replyRes.data ?? []) as Row[];
  const names = new Map((staffRes.data ?? []).map((x) => [x.id as string, x.codename as string]));
  const who = (x: string | null) => (x ? names.get(x) ?? "Someone" : "Someone");
  const boss = me.role === "admin" || w.from_id === me.id;
  const mine = w.to_id === me.id;
  const open = isOpen(w);
  const [state, look] = workState(w);
  const late = open && w.due_date < today;
  const gone = open && !people.some((p) => p.id === w.to_id);
  const canDelete = boss && !w.accepted_at && !rows.some((r) => r.created_by !== w.from_id && r.created_by !== me.id);
  // The last request for more time that nobody has answered with a new date.
  const ask = [...rows].reverse().find((r) => r.kind === "more_time" || r.kind === "new_date");
  const wants = open && ask?.kind === "more_time" ? ask : null;
  const others = people.filter((p) => p.id !== w.to_id && p.id !== w.from_id);

  const line = (r: Row) => ({
    accepted: `${who(r.created_by)} accepted it`,
    more_time: `${who(r.created_by)} asks for more time, until ${fmtDate(r.day)}`,
    new_date: `${who(r.created_by)} changed the due date to ${fmtDate(r.day)}`,
    passed: `${who(r.created_by)} passed it to ${who(r.person_id)}`,
    done: `${who(r.created_by)} marked it as done`,
    reopened: `${who(r.created_by)} opened it again`,
    cancelled: `${who(r.created_by)} cancelled it`,
  } as Record<string, string>)[r.kind];
  const step = (name: string, label: string, variant: "primary" | "ghost" = "ghost", more?: Record<string, string>) => (
    <form action={workStep}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="step" value={name} />
      {Object.entries(more ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Submit variant={variant}>{label}</Submit>
    </form>
  );
  const summary = btn;
  const panel = "mt-2 flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3";

  return (
    <AppShell active="/sent">
      {((unread.data ?? []) as { work_id: string }[]).some((u) => u.work_id === id) && <MarkSeen id={id} />}
      <Link href={back} className="text-sm text-navy hover:underline">← {backName}</Link>
      <Flash ok={sp.ok} err={sp.err} />
      {sp.edit && boss && open ? (
        <Card title="Edit work" className="w-full max-w-3xl">
          <WorkForm work={{ id, caseId: w.case_id ?? "", noCase: !w.case_id, title: w.title, details: w.details ?? "", to: gone ? "" : w.to_id, due: w.due_date }}
            cases={await caseOptions(sb, w.case_id)} people={people.filter((p) => p.id !== w.from_id)} cancel={workHref(id, from)} from={from} />
        </Card>
      ) : (
        <Card className="w-full max-w-3xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold break-words text-slate-900">{w.title}</h1>
              <p className="mt-1 text-[13px] text-slate-500">
                {w.case_id ? <Link href={`/cases/${w.case_id}`} className="text-navy hover:underline">{aboutCase(w)}</Link> : aboutCase(w)}
                {" "}· from {who(w.from_id)} to {who(w.to_id)} · due {fmtDate(w.due_date)}
              </p>
            </div>
            <span className="flex flex-wrap gap-1.5">
              {late && <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-brand-red">{dueText(w.due_date, today)}</span>}
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${look}`}>{state}</span>
            </span>
          </div>
          {w.details && <p className="mt-3 text-sm break-words whitespace-pre-wrap text-slate-800">{w.details}</p>}
          {gone && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{who(w.to_id)} cannot open the CRM any more. Pass this to someone else.</p>}
          {wants && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span>{who(wants.created_by)} asks for more time, until <b>{fmtDate(wants.day)}</b>.</span>
              {boss ? step("new_date", `Agree to ${fmtDate(wants.day)}`, "ghost", { day: wants.day! }) : <span className="text-[13px]">Waiting for {who(w.from_id)}.</span>}
            </div>
          )}

          {(mine || boss) && (
            <div className="mt-4 flex flex-wrap items-start gap-2">
              {open && mine && !w.accepted_at && step("accepted", "Accept", "primary")}
              {open && step("done", "Mark as done")}
              {open && mine && !wants && (
                <details key={`ask${rows.length}`}><summary className={summary}>Ask for more time</summary>
                  <form action={workStep} className={panel}>
                    <input type="hidden" name="id" value={id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="step" value="more_time" />
                    <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">Until</span><DatePick name="day" defaultValue={addDays(w.due_date > today ? w.due_date : today, 3)} label="Until" /></div>
                    <Field label="Why (optional)" className="flex-[1_1_180px]"><input name="body" maxLength={300} className={inputCls} /></Field>
                    <Submit>Ask</Submit>
                  </form>
                </details>
              )}
              {open && others.length > 0 && (
                <details key={`pass${rows.length}`}><summary className={summary}>Pass to someone else</summary>
                  <form action={workStep} className={panel}>
                    <input type="hidden" name="id" value={id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="step" value="passed" />
                    <Field label="Pass to" className="flex-[1_1_140px]"><select name="to" required defaultValue="" className={inputCls}><option value="" disabled>Choose</option>{others.map((p) => <option key={p.id} value={p.id}>{p.codename}</option>)}</select></Field>
                    <Field label="Why (optional)" className="flex-[1_1_180px]"><input name="body" maxLength={300} className={inputCls} /></Field>
                    <Submit>Pass on</Submit>
                  </form>
                </details>
              )}
              {!open && step("reopened", "Open again")}
            </div>
          )}
          {boss && open && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <Link href={`/sent/${id}?edit=1&from=${from}`} className={btnSmall}>Edit</Link>
              {canDelete ? <DeleteButton action={deleteWork} fields={{ id, from }} question="Delete this work?" small />
                : <DeleteButton action={workStep} fields={{ id, from, step: "cancelled" }} label="Cancel this work" question="Cancel this work?" confirm="Yes, cancel work" small />}
              <span className="text-[13px] text-slate-500">For the sender and Admin</span>
            </div>
          )}

          <div className="mt-4 border-t border-slate-200 pt-1">
            {rows.map((r) => r.kind === "reply"
              ? <ReplyRow key={`${r.id}${r.updated_at}`} workId={id} from={from} r={{ id: r.id, mine: r.created_by === me.id, who: who(r.created_by), at: when(r.created_at), body: r.body ?? "", edited: r.updated_at !== r.created_at }} />
              : <p key={r.id} className="border-b border-slate-100 py-2.5 text-[13px] text-slate-500 last:border-0">{when(r.created_at)} · {line(r)}{r.body ? `: ${r.body}` : ""}</p>)}
            <ReplyForm key={rows.length} workId={id} from={from} />
            <p className="mt-2 text-[13px] text-slate-500">{w.case_id ? "Everything here also shows on the case page. " : ""}No ID card numbers or health details, as in Notes.</p>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
