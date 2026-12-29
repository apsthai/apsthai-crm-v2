"use client";

import { useState } from "react";
import { btnSmall } from "./buttons";
import { inputCls } from "./fields";

export type Found = { id: string; label: string; sub?: string; search?: string }; // search: other words to find it by, in small letters

// Find a student or a case: type a part of the name and pick from the list. The same everywhere.
export function FindPick({ options, value, onChange, name, label, none, placeholder = "Type a student name", autoFocus, onType }: {
  options: Found[]; value: string; onChange: (id: string) => void; name?: string; label: string; none: string; placeholder?: string; autoFocus?: boolean; onType?: (q: string) => void;
}) {
  const [q, setQ] = useState("");
  const type = (t: string) => { setQ(t); onType?.(t); };
  const chosen = options.find((c) => c.id === value);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? options.filter((c) => { const t = `${c.label} ${c.search ?? ""}`.toLowerCase(); return words.every((w) => t.includes(w)); }) : [];
  const text = (c: Found) => <span className="min-w-0"><span className="block font-medium break-words text-slate-900">{c.label}</span>{c.sub && <span className="block text-[13px] break-words text-slate-500">{c.sub}</span>}</span>;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[13px] font-medium text-slate-600">{label}</span>
      {name && <input type="hidden" name={name} value={value} />}
      {chosen ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-navy bg-navy-50 px-3 py-2 text-sm">
          {text(chosen)}
          <button type="button" onClick={() => { onChange(""); type(""); }} className={`${btnSmall} flex-none`}>Change</button>
        </div>
      ) : (
        <>
          <input value={q} onChange={(e) => type(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (found[0]) onChange(found[0].id); } }}
            aria-label={label} placeholder={placeholder} autoComplete="off" autoFocus={autoFocus} className={inputCls} />
          {words.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              {found.slice(0, 8).map((c) => (
                <button key={c.id} type="button" onClick={() => onChange(c.id)} className="block min-h-11 w-full border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 hover:bg-navy-50">{text(c)}</button>
              ))}
              {found.length > 8 && <p className="px-3 py-2 text-[13px] text-slate-500">{found.length - 8} more. Type a little more of the name.</p>}
              {found.length === 0 && <p className="px-3 py-2 text-[13px] text-slate-500">{none}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
