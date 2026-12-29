"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, formEnd } from "@/components/buttons";
import { DeleteButton } from "@/components/delete-button";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { Empty, ErrorBox } from "@/components/messages";
import { WhenPick } from "@/components/when-pick";
import { nextStep, tick } from "../../dashboard/actions";
import { Ask } from "../../dashboard/todo-list";
import { addTask, deleteTask, toggleTask, updateTask } from "./actions";

export type Step = { id: string; title: string; date: string; due: string; tone: "late" | "today" | "plain"; assigned: string | null; who: string; done: boolean; mayTick: boolean };
type Person = { id: string; name: string };
const wide = `${btn} flex-1 whitespace-nowrap sm:flex-none`;

// Buttons with words, no tick box (owner, 29 Dec 2026).
function StepRow({ t, caseId, canEdit, people, today, busy, onDone }: { t: Step; caseId: string; canEdit: boolean; people: Person[]; today: string; busy: boolean; onDone: () => void }) {
  const [edit, setEdit] = useState(false);
  if (edit) return (
    <li className="my-2 flex flex-col gap-2.5 rounded-lg bg-slate-50 p-3">
      <form action={updateTask} className="flex flex-col gap-2.5">
        <input type="hidden" name="case_id" value={caseId} /><input type="hidden" name="task_id" value={t.id} />
        <Field label="Task"><input name="title" required defaultValue={t.title} className={inputCls} /></Field>
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">When</span><WhenPick today={today} value={t.date} /></div>
          <Field label="Who does it" className="flex-[1_1_140px]">
            <select name="assigned_to" defaultValue={t.assigned ?? ""} className={inputCls}>
              {[...people, ...(t.assigned && !people.some((p) => p.id === t.assigned) ? [{ id: t.assigned, name: t.who }] : [])].map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </div>
        <div className={formEnd}><button type="button" onClick={() => setEdit(false)} className={btn}>Cancel</button><Submit>Save changes</Submit></div>
      </form>
      <div className="border-t border-slate-200 pt-2.5"><DeleteButton action={deleteTask} fields={{ case_id: caseId, task_id: t.id }} question="Delete this?" small /></div>
    </li>
  );
  return (
    <li className="flex flex-wrap items-center gap-x-3 border-b border-slate-100 py-1 text-sm last:border-0">
      <span className={`min-w-0 flex-[1_1_150px] py-1.5 break-words ${t.done ? "text-slate-400 line-through" : ""}`}>{t.title}<span className="block text-[13px] text-slate-500">{t.who}</span></span>
      <span className={`flex-none text-right text-[13px] ${t.tone === "late" ? "font-semibold text-brand-red" : t.tone === "today" ? "font-semibold text-navy" : "text-slate-500"}`}>{t.due}</span>
      <span className="flex w-full items-center gap-2 pb-2 sm:w-auto sm:py-1">
        {t.mayTick && !t.done && <button type="button" data-edit disabled={busy} aria-label={`Mark as done: ${t.title}`} onClick={onDone} className={wide}>Mark as done</button>}
        {t.mayTick && t.done && (
          <form action={toggleTask} className="contents">
            <input type="hidden" name="case_id" value={caseId} /><input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="done" value="0" />
            <button type="submit" data-edit aria-label={`Not done yet: ${t.title}`} className={wide}>Not done yet</button>
          </form>
        )}
        {canEdit && <button type="button" data-edit aria-label={`Edit task ${t.title}`} onClick={() => setEdit(true)} className={wide}>Edit</button>}
      </span>
    </li>
  );
}

// The tasks of the case: what happens next, and when. First on the page, so the next step is what people see.
export function NextSteps({ steps, caseId, canEdit, people, me, today, student }: { steps: Step[]; caseId: string; canEdit: boolean; people: Person[]; me: string; today: string; student: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState<Step | null>(null); // just marked as done, waiting for the next step
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Not a transition: that would keep the buttons grey until the whole page behind them has loaded again.
  const run = async (f: () => Promise<string | null>, ok: () => void) => {
    setBusy(true);
    const e = await f().catch(() => "Something went wrong, please try again");
    setBusy(false); setErr(e);
    if (!e) { ok(); router.refresh(); }
  };
  const rest = steps.filter((t) => t.id !== asking?.id);
  const open = rest.filter((t) => !t.done), done = rest.filter((t) => t.done);
  const close = () => setAsking(null);
  // The next step goes to the person who did this one, while they are still on the case.
  const to = people.some((p) => p.id === asking?.assigned) ? asking?.assigned : me;
  // The key changes after a save, so an open edit box comes back closed.
  const row = (t: Step) => <StepRow key={`${t.id}|${t.title}|${t.date}|${t.assigned}|${t.done}`} t={t} caseId={caseId} canEdit={canEdit} people={people} today={today} busy={busy} onDone={() => run(() => tick("task", t.id, true), () => setAsking(t))} />;
  return (
    <>
      <ErrorBox>{err}</ErrorBox>
      {asking && <Ask key={asking.id} today={today} student={student} busy={busy} skip={() => { close(); router.refresh(); }}
        undo={() => run(() => tick("task", asking.id, false), close)} save={(title, day) => run(() => nextStep(caseId, title, day, to), close)} />}
      {open.length === 0 && !asking && <Empty>No next step yet.</Empty>}
      <ul className="flex flex-col">{open.map(row)}</ul>
      {canEdit && (
        <form key={steps.length} action={addTask} className="mt-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="case_id" value={caseId} />
          <input name="title" required placeholder="What happens next?" aria-label="New task" className={`${inputCls} flex-[1_1_100%]`} />
          <WhenPick today={today} />
          {people.length > 1 ? (
            <select name="assigned_to" aria-label="Who does it" className={`${inputCls} !w-auto`} defaultValue={people.some((p) => p.id === me) ? me : people[0].id}>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : <input type="hidden" name="assigned_to" value={people[0]?.id ?? me} />}
          <Submit className="ml-auto">Add step</Submit>
        </form>
      )}
      {done.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-[13px] text-navy">Done ({done.length})</summary><ul className="mt-1 flex flex-col">{done.map(row)}</ul></details>}
    </>
  );
}
