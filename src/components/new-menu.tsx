"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./icons";

const ITEMS = [
  ["/cases/new", "New case"], ["/cases/add?what=task", "Task on a case"], ["/cases/add?what=note", "Note on a case"],
  ["/sent/new", "Send work to someone"], ["/work-log#form", "Add to the work log"],
];

// The New button: a list under the button on a computer, a sheet from the bottom on a phone.
export function NewMenu({ workLog, phone = false, on = false }: { workLog: boolean; phone?: boolean; on?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  const close = () => setOpen(false);
  const items = ITEMS.filter(([href]) => workLog || !href.startsWith("/work-log")).map(([href, label]) => (
    <Link key={href} href={href} onClick={close} className={`flex items-center border-b border-slate-100 last:border-0 hover:bg-slate-50 ${phone ? "min-h-14 px-5 text-base" : "min-h-11 px-4 text-sm"}`}>{label}</Link>
  ));
  if (!phone) return (
    <div className="relative hidden md:block">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-10 items-center gap-1.5 rounded-lg bg-navy px-4 font-medium text-white hover:bg-navy-dark"><Icon name="plus" size={18} />New</button>
      {open && (
        <>
          <button type="button" aria-label="Close" tabIndex={-1} onClick={close} className="fixed inset-0 z-30 cursor-default" />
          <div className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg">{items}</div>
        </>
      )}
    </div>
  );
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(true)} className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${on ? "font-semibold text-navy" : "text-slate-600"}`}><Icon name="plus" />New</button>
      {open && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end">
          <button type="button" aria-label="Close" tabIndex={-1} onClick={close} className="absolute inset-0 bg-slate-900/40" />
          <div role="dialog" aria-modal="true" aria-label="New" className="relative rounded-t-2xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3"><h2 className="text-lg font-semibold text-slate-900">New</h2>
              <button type="button" onClick={close} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm text-navy">Close</button></div>
            {items}
          </div>
        </div>
      )}
    </>
  );
}
