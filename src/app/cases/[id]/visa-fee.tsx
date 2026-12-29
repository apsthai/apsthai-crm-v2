"use client";

import Link from "next/link";
import { useState } from "react";
import { btn, formEnd } from "@/components/buttons";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { fmtTHB } from "@/lib/money";
import { setVisaFee } from "./actions";

// Fee charged, or free because the student is already a Study Abroad or Summer client.
export function VisaFee({ caseId, fee, because, cases, canEdit, isAdmin, price, team, hasMoney }: {
  caseId: string; fee: string | null; because: string | null; cases: { id: string; label: string }[]; canEdit: boolean; isAdmin: boolean;
  price: number | null; team: number | null; hasMoney: boolean;
}) {
  const [pick, setPick] = useState(fee);
  const [why, setWhy] = useState(because ?? (fee === "free" ? "" : cases[0]?.id ?? ""));
  const cause = cases.find((c) => c.id === because);
  const noCase = !cases.length && !isAdmin;
  const options = [
    { id: "charged", name: "Fee charged", sub: [price && `${fmtTHB(price)} incl. VAT.`, team && `The team gets ${fmtTHB(team)}.`].filter(Boolean).join(" ") || "The family pays the visa fee.", off: false },
    { id: "free", name: "Free", sub: "Study Abroad or Summer client. No payout.", off: hasMoney || noCase },
  ];
  const changed = pick !== fee || (pick === "free" && why !== (because ?? ""));
  return (
    <form action={setVisaFee} className="flex flex-col gap-3">
      <input type="hidden" name="case_id" value={caseId} />
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={!canEdit}>
        <legend className="sr-only">Visa fee</legend>
        {options.map((o) => (
          <label key={o.id} className={`flex flex-col gap-0.5 rounded-xl border-2 px-4 py-3.5 has-focus-visible:ring-3 has-focus-visible:ring-navy/15 ${pick === o.id ? "border-navy bg-navy-50" : "border-slate-300 bg-white"} ${o.off ? "opacity-60" : canEdit ? "cursor-pointer hover:border-navy" : ""}`}>
            <input type="radio" name="fee" value={o.id} checked={pick === o.id} disabled={o.off} onChange={() => setPick(o.id)} className="sr-only" />
            <span className="text-[15px] font-semibold">{o.name}</span><span className="text-[13px] text-slate-600">{o.sub}</span>
          </label>
        ))}
      </fieldset>
      {pick === "free" && (canEdit ? (
        <Field label="Free because of this case">
          <select name="because" value={why} onChange={(e) => setWhy(e.target.value)} className={inputCls}>
            {cases.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            {isAdmin && <option value="">Another reason (Admin only)</option>}
          </select>
        </Field>
      ) : <p className="text-[13px] text-slate-600">Free because of: {cause ? <Link href={`/cases/${cause.id}`} className="text-navy hover:underline">{cause.label}</Link> : "Admin's decision"}</p>)}
      {canEdit && hasMoney && <p className="text-[13px] text-slate-500">Money has come in, so the case stays Fee charged.</p>}
      {canEdit && !hasMoney && noCase && <p className="text-[13px] text-slate-500">This student has no Study Abroad or Summer case, so Free cannot be chosen without Admin.</p>}
      {canEdit && changed && <div className={formEnd}><button type="button" onClick={() => { setPick(fee); setWhy(because ?? cases[0]?.id ?? ""); }} className={btn}>Cancel</button><Submit>{fee ? "Save changes" : "Save visa fee"}</Submit></div>}
    </form>
  );
}
