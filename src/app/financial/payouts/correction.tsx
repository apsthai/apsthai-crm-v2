"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { btn, formEnd } from "@/components/buttons";
import { Field, inputCls } from "@/components/fields";
import { DeleteButton } from "@/components/delete-button";
import { Submit } from "@/components/submit";
import { fmtDate } from "@/lib/dates";
import { n2, round2 } from "@/lib/fin";
import { ErrorBox } from "@/components/messages";
import { deleteCorrection, saveCorrection } from "../actions";

export type Fix = {
  id: string | null; // a correction already saved in an open round
  line: string | null; // the line it corrects; none for somebody who was left out
  title: string; who: string;
  paid: number; // what the line came to so far, earlier corrections included
  amount: number | null; reason: string; payDate: string | null; // the round it goes into
};

const num = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(/[,\s]/g, "").replace("−", "-")));

// Correct a line that was already checked or paid: type the right amount, the difference goes into the next open round.
export function CorrectionForm({ fix, month, people }: { fix: Fix; month: string; people: { value: string; label: string }[] }) {
  const [err, action, busy] = useActionState(saveCorrection, null);
  const [v, setV] = useState(fix.amount === null ? "" : n2(fix.line ? fix.paid + fix.amount : fix.amount));
  const typed = num(v);
  const diff = Number.isNaN(typed) ? 0 : round2(fix.line ? typed - fix.paid : typed);
  // It is on the page twice (table and phone cards), one of them hidden. Bring the one in sight fully into view.
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (box.current?.offsetParent) box.current.scrollIntoView({ block: "nearest" }); }, []);
  return (
    <section ref={box} className="no-print rounded-xl border-2 border-navy bg-white px-5 py-4">
      <h2 className="text-base font-semibold text-slate-900">{fix.id ? "Change the correction" : fix.line ? "Correct an amount" : "Add a correction"}{fix.title && `: ${fix.title}`}</h2>
      <p className="mt-0.5 text-[13px] text-slate-500">
        {fix.line ? `${fix.who} got ฿${n2(fix.paid)} for this. That round stays as it is.` : "For somebody who was left out, or an amount that belongs to no line."}
        {" "}The difference goes into the next round{fix.payDate ? `, paid ${fmtDate(fix.payDate)}` : ""}.
      </p>
      <form className="mt-3 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
        <input type="hidden" name="month" value={month} />
        {fix.id && <input type="hidden" name="id" value={fix.id} />}
        {fix.line && <input type="hidden" name="line" value={fix.line} />}
        <div className="flex flex-wrap gap-3">
          {!fix.line && !fix.id && (
            <Field label="Person or partner" className="flex-[1_1_180px]">
              <select name="who" required defaultValue="" className={inputCls}>
                <option value="" disabled>Choose</option>
                {people.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </Field>
          )}
          <Field label={fix.line ? "The right amount (THB)" : "Amount (THB), with a minus to take off"} className="flex-[1_1_200px]">
            <input name="amount" required inputMode={fix.line ? "decimal" : "text"} value={v} onChange={(e) => setV(e.target.value)} className={`${inputCls} text-right`} />
          </Field>
          <Field label="Reason (shown on the summary)" className="flex-[3_1_280px]">
            <input name="reason" required maxLength={300} defaultValue={fix.reason} placeholder="e.g. The fee was GBP 24,000, not 21,000" className={inputCls} />
          </Field>
        </div>
        <p className="text-sm" aria-live="polite">
          {diff === 0 ? <span className="text-slate-500">{v.trim() === "" ? "Type the amount." : "Nothing to correct yet."}</span>
            : <>Next round: <b className={diff < 0 ? "text-brand-red" : "text-emerald-700"}>{diff < 0 ? "−" : "+"}฿{n2(Math.abs(diff))}</b> {diff < 0 ? "taken off" : "added"}</>}
        </p>
        <ErrorBox>{err}</ErrorBox>
        <div className={formEnd}>
          <Link href={`/financial/payouts?m=${month}`} scroll={false} className={btn}>Cancel</Link>
          <Submit busy={busy}>{fix.id ? "Save changes" : "Save correction"}</Submit>
        </div>
      </form>
      {fix.id && <div className="mt-3 border-t border-slate-100 pt-3"><DeleteButton action={deleteCorrection} fields={{ id: fix.id, month }} label="Delete correction" question="Delete this correction?" small /></div>}
    </section>
  );
}
