"use client";

import { useState } from "react";
import { DatePick } from "@/components/date-pick";
import { DeleteButton } from "@/components/delete-button";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { addTask, deleteTask, toggleTask, updateTask } from "./actions";

export type Step = { id: string; title: string; date: string; due: string; tone: "late" | "today" | "plain"; assigned: string | null; who: string; done: boolean; mayTick: boolean };
type Person = { id: string; name: string };
const btn = "flex min-h-10 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-medium whitespace-nowrap text-navy hover:border-navy sm:flex-none";

// Buttons with words, no tick box (owner, 29 Dec 2026).
function StepRow({ t, caseId, canEdit, people }: { t: Step; caseId: string; canEdit: boolean; people: Person[] }) {
  const [edit, setEdit] = useState(false);
  if (edit) return (
    <li className="my-2 flex flex-col gap-2.5 rounded-lg bg-slate-50 p-3">
      <form action={updateTask} className="flex flex-col gap-2.5">
        <input type="hidden" name="case_id" value={caseId} /><input type="hidden" name="task_id" value={t.id} />
        <Field label="Task"><input name="title" required defaultValue={t.title} className={inputCls} /></Field>
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">Date</span><DatePick name="due_date" defaultValue={t.date} label="Date" /></div>
          <Field label="Who does it" className="flex-[1_1_140px]">
            <select name="assigned_to" defaultValue={t.assigned ?? ""} className={inputCls}>
              {[...people, ...(t.assigned && !people.some((p) => p.id === t.assigned) ? [{ id: t.assigned, name: t.who }] : [])].map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex gap-2"><Submit>Save</Submit><button type="button" onClick={() => setEdit(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-navy hover:border-navy">Cancel</button></div>
      </form>
      <div className="border-t border-slate-200 pt-2.5"><DeleteButton action={deleteTask} fields={{ case_id: caseId, task_id: t.id }} question="Delete this?" small /></div>
    </li>
  );
  return (
    <li className="flex flex-wrap items-center gap-x-3 border-b border-slate-100 py-1 text-sm last:border-0">
      <span className={`min-w-0 flex-[1_1_150px] py-1.5 break-words ${t.done ? "text-slate-400 line-through" : ""}`}>{t.title}<span className="block text-[13px] text-slate-500">{t.who}</span></span>
      <span className={`flex-none text-right text-[13px] ${t.tone === "late" ? "font-semibold text-brand-red" : t.tone === "today" ? "font-semibold text-navy" : "text-slate-500"}`}>{t.due}</span>
      <span className="flex w-full items-center gap-2 pb-2 sm:w-auto sm:py-1">
        {t.mayTick && (
          <form action={toggleTask} className="contents">
            <input type="hidden" name="case_id" value={caseId} /><input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="done" value={t.done ? "0" : "1"} />
            <button type="submit" data-edit aria-label={t.done ? `Not done yet: ${t.title}` : `Mark as done: ${t.title}`} className={btn}>{t.done ? "Not done yet" : "Mark as done"}</button>
          </form>
        )}
        {canEdit && <button type="button" data-edit aria-label={`Edit task ${t.title}`} onClick={() => setEdit(true)} className={btn}>Edit</button>}
      </span>
    </li>
  );
}

// The tasks of the case: what happens next, and when. First on the page, so the next step is what people see.
export function NextSteps({ steps, caseId, canEdit, people, me, days }: { steps: Step[]; caseId: string; canEdit: boolean; people: Person[]; me: string; days: { label: string; date: string }[] }) {
  const [when, setWhen] = useState(days[0].date);
  const open = steps.filter((t) => !t.done), done = steps.filter((t) => t.done);
  // The key changes after a save, so an open edit box comes back closed.
  const row = (t: Step) => <StepRow key={`${t.id}|${t.title}|${t.date}|${t.assigned}|${t.done}`} t={t} caseId={caseId} canEdit={canEdit} people={people} />;
  return (
    <>
      {open.length === 0 && <p className="py-1 text-sm text-slate-400">No next step yet.</p>}
      <ul className="flex flex-col">{open.map(row)}</ul>
      {canEdit && (
        <form key={steps.length} action={addTask} className="mt-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="case_id" value={caseId} />
          <input name="title" required placeholder="What happens next?" aria-label="New task" className={`${inputCls} flex-[1_1_220px] !w-auto`} />
          <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value)} className={`${inputCls} !w-auto`}>
            {days.map((d) => <option key={d.label} value={d.date}>{d.label}</option>)}
            <option value="">Pick a date</option>
          </select>
          {when ? <input type="hidden" name="due_date" value={when} /> : <DatePick name="due_date" defaultValue={days[0].date} label="Date" />}
          {people.length > 1 ? (
            <select name="assigned_to" aria-label="Who does it" className={`${inputCls} !w-auto`} defaultValue={people.some((p) => p.id === me) ? me : people[0].id}>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : <input type="hidden" name="assigned_to" value={people[0]?.id ?? me} />}
          <Submit>Add</Submit>
        </form>
      )}
      {done.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-[13px] text-navy">Done ({done.length})</summary><ul className="mt-1 flex flex-col">{done.map(row)}</ul></details>}
    </>
  );
}
