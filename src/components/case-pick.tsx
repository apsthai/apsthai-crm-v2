"use client";

import { useState } from "react";
import { inputCls } from "./fields";

export type CaseOption = { id: string; label: string };

// Pick a case by typing a part of the student's name.
export function CasePick({ cases, value, onChange, name }: { cases: CaseOption[]; value: string; onChange: (id: string) => void; name?: string }) {
  const [q, setQ] = useState("");
  const chosen = cases.find((c) => c.id === value);
  const found = q.trim() ? cases.filter((c) => c.label.toLowerCase().includes(q.trim().toLowerCase())) : [];
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] font-medium text-slate-600">Case</span>
      {name && <input type="hidden" name={name} value={value} />}
      {chosen ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
          <span className="font-medium">{chosen.label}</span>
          <button type="button" onClick={() => { onChange(""); setQ(""); }} className="text-[13px] text-navy hover:underline">Change</button>
        </div>
      ) : (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (found[0]) onChange(found[0].id); } }}
            aria-label="Student name" placeholder="Type a student name" autoComplete="off" className={inputCls} />
          {q.trim() && (
            <div className="overflow-hidden rounded-lg border border-slate-200">
              {found.slice(0, 8).map((c) => (
                <button key={c.id} type="button" onClick={() => onChange(c.id)} className="block min-h-11 w-full border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 hover:bg-navy-50">{c.label}</button>
              ))}
              {found.length > 8 && <p className="px-3 py-2 text-[13px] text-slate-500">{found.length - 8} more. Type a little more of the name.</p>}
              {found.length === 0 && <p className="px-3 py-2 text-[13px] text-slate-500">No open case with this name.</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
