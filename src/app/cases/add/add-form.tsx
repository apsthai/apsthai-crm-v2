"use client";

import { useState } from "react";
import { formEnd } from "@/components/buttons";
import { CasePick, type CaseOption } from "@/components/case-pick";
import { DatePick } from "@/components/date-pick";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { addNote, addTask } from "../[id]/actions";
import { WithSelect } from "../[id]/with-select";

export function AddForm({ note, cases, me, today, days }: { note: boolean; cases: CaseOption[]; me: string; today: string; days: { label: string; date: string }[] }) {
  const [caseId, setCase] = useState("");
  const [when, setWhen] = useState(days[0].date);
  return (
    <div className="flex flex-col gap-3.5">
      <CasePick cases={cases} value={caseId} onChange={setCase} />
      {cases.length === 0 && <p className="text-[13px] text-slate-500">You have no open case yet.</p>}
      <form action={note ? addNote : addTask} className="flex flex-col gap-3.5">
        <input type="hidden" name="case_id" value={caseId} />
        {note ? (
          <>
            <Field label="Note"><textarea name="body" required rows={4} maxLength={4000} placeholder="What was talked about. No ID card numbers or health details." className={inputCls} /></Field>
            <div className="flex flex-wrap gap-2"><DatePick name="talked_on" defaultValue={today} label="Date talked" /><WithSelect /></div>
          </>
        ) : (
          <>
            <input type="hidden" name="assigned_to" value={me} />
            <Field label="Task"><input name="title" required placeholder="What happens next?" className={inputCls} /></Field>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value)} className={`${inputCls} !w-auto`}>
                {days.map((d) => <option key={d.label} value={d.date}>{d.label}</option>)}
                <option value="">Pick a date</option>
              </select>
              {when ? <input type="hidden" name="due_date" value={when} /> : <DatePick name="due_date" defaultValue={days[0].date} label="Date" />}
            </div>
          </>
        )}
        <div className={formEnd}>{caseId ? <Submit>{note ? "Add note" : "Add task"}</Submit> : <span className="text-[13px] text-slate-500">Choose the case first.</span>}</div>
      </form>
    </div>
  );
}
