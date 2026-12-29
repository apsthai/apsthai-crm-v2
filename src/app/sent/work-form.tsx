"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { btn, formEnd } from "@/components/buttons";
import { CasePick, type CaseOption } from "@/components/case-pick";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { ErrorBox } from "@/components/messages";
import { WhenPick } from "@/components/when-pick";
import { saveWork } from "./actions";
import type { From } from "./shared";

export type WorkIn = { id: string | null; caseId: string; noCase: boolean; title: string; details: string; to: string; due: string };

export function WorkForm({ work, cases, people, cancel, from, today }: { work: WorkIn; cases: CaseOption[]; people: { id: string; codename: string }[]; cancel: string; from: From; today: string }) {
  const [err, action, busy] = useActionState(saveWork, null);
  const [caseId, setCase] = useState(work.caseId);
  const [none, setNone] = useState(work.noCase);
  return (
    <form className="flex flex-col gap-3.5" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <input type="hidden" name="from" value={from} />
      {work.id && <input type="hidden" name="id" value={work.id} />}
      {!none && <CasePick cases={cases} value={caseId} onChange={setCase} name="case_id" />}
      <label className="flex min-h-8 items-center gap-2 text-sm"><input type="checkbox" name="no_case" checked={none} onChange={(e) => setNone(e.target.checked)} className="size-4 accent-navy" />Not about a case</label>
      <Field label="What needs to be done"><input name="title" required maxLength={200} defaultValue={work.title} className={inputCls} /></Field>
      <Field label="Details (optional)"><textarea name="details" rows={3} maxLength={4000} defaultValue={work.details} placeholder="Anything they need to know" className={inputCls} /></Field>
      <div className="flex flex-wrap gap-3">
        <Field label="Send to" className="flex-[1_1_160px]">
          <select name="to" required defaultValue={work.to} className={inputCls}>
            <option value="" disabled>Choose</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.codename}</option>)}
          </select>
        </Field>
        <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">Due</span><WhenPick name="due" today={today} value={work.id ? work.due : undefined} label="Due" /></div>
      </div>
      <p className="text-[13px] text-slate-500">No ID card numbers or health details, as in Notes.</p>
      <ErrorBox>{err}</ErrorBox>
      <div className={formEnd}>
        <Link href={cancel} className={btn}>Cancel</Link>
        <Submit busy={busy}>{work.id ? "Save changes" : "Send"}</Submit>
      </div>
    </form>
  );
}
