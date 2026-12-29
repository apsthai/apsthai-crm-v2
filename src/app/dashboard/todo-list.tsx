"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { inputCls } from "@/components/fields";
import { accept, type Kind, nextStep, tick } from "./actions";

export type Todo = {
  key: string; kind: Kind; id: string; title: string; sub: string; href: string; due: string; late: boolean;
  caseId: string | null; student: string | null; fresh?: boolean; // fresh: sent to you and not accepted yet
};
const btn = "flex min-h-10 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium whitespace-nowrap text-navy hover:border-navy disabled:opacity-50 sm:flex-none";
type Row = { item: Todo; step: "ask" | "done"; next?: string; when?: string };

// Every line has buttons with words, no tick box (owner, 29 Dec 2026). Work that was just sent is accepted first.
// A task that is marked as done then asks for the next step, so the case does not get forgotten.
export function TodoList({ items, days, empty }: { items: Todo[]; days: { label: string; date: string }[]; empty?: string }) {
  const [acted, setActed] = useState<Record<string, Row>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  // A ticked line stays until the page is opened again, also when the list behind it is loaded again.
  const shown = [...items, ...Object.values(acted).map((r) => r.item).filter((i) => !items.some((x) => x.key === i.key))];
  const put = (k: string, r: Row | null) => setActed((m) => { const n = { ...m }; if (r) n[k] = r; else delete n[k]; return n; });
  const run = (f: () => Promise<string | null>, ok: () => void) => start(async () => { const e = await f(); setErr(e); if (!e) ok(); });

  if (!shown.length) return empty ? <p className="py-2 text-sm text-slate-400">{empty}</p> : null;
  return (
    <ul className="flex flex-col">
      {err && <li role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-brand-red">{err}</li>}
      {shown.map((t) => {
        const r = acted[t.key];
        const undo = () => run(() => tick(t.kind, t.id, false), () => put(t.key, null));
        return (
          <li key={t.key} className="border-b border-slate-100 last:border-0">
            {!r ? (
              <div className="flex flex-wrap items-center gap-x-3 py-1">
                <Link href={t.href} className="group min-w-0 flex-1 py-2 text-sm">
                  <span className="block font-medium break-words text-navy group-hover:underline">{t.title}</span>
                  <span className="block text-[13px] text-slate-500">{t.sub}</span>
                </Link>
                {t.fresh && <span className="rounded-full bg-navy px-2 py-0.5 text-xs font-semibold text-white">New</span>}
                <span className={`flex-none text-right text-[13px] ${t.late ? "font-semibold text-brand-red" : "text-slate-500"}`}>{t.due}</span>
                <span className="flex w-full gap-2 pb-2 sm:w-auto sm:py-1.5">
                  {t.fresh
                    ? <button type="button" disabled={busy} onClick={() => run(() => accept(t.id), () => {})} className="min-h-10 flex-1 rounded-lg bg-navy px-4 text-sm font-medium text-white hover:bg-navy-dark disabled:opacity-50 sm:flex-none">Accept</button>
                    : <button type="button" disabled={busy} aria-label={`Mark as done: ${t.title}`}
                        onClick={() => run(() => tick(t.kind, t.id, true), () => put(t.key, { item: t, step: t.kind === "task" && t.caseId ? "ask" : "done" }))} className={btn}>Mark as done</button>}
                  <Link href={t.href} aria-label={`Open: ${t.title}`} className={btn}>Open</Link>
                </span>
              </div>
            ) : r.step === "ask" ? <Ask t={t} days={days} busy={busy} undo={undo}
              skip={() => put(t.key, { item: t, step: "done" })}
              save={(title, d) => run(() => nextStep(t.caseId!, title, d.date), () => put(t.key, { item: t, step: "done", next: title, when: d.label }))} /> : (
              <div className="flex items-center gap-3 py-2.5 text-sm">
                <span aria-hidden="true" className="flex size-[22px] flex-none items-center justify-center rounded-md bg-navy text-xs text-white">✓</span>
                <span className="min-w-0 flex-1">{r.next ? `Next: ${r.next} · ${r.when!.toLowerCase()}` : `Done: ${t.title}`}
                  <span className="block text-[13px] text-slate-500">{t.student}</span></span>
                {!r.next && <button type="button" disabled={busy} onClick={undo} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-navy hover:border-navy">Undo</button>}
                <Link href={t.href} aria-label={`Open: ${t.title}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-navy hover:border-navy">Open</Link>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Ask({ t, days, busy, save, skip, undo }: { t: Todo; days: { label: string; date: string }[]; busy: boolean; save: (title: string, d: { label: string; date: string }) => void; skip: () => void; undo: () => void }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(1);
  const ghost = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy hover:border-navy disabled:opacity-50";
  return (
    <form className="my-2 flex flex-col gap-2.5 rounded-lg bg-navy-50 p-3" onSubmit={(e) => { e.preventDefault(); if (title.trim()) save(title.trim(), days[day]); }}>
      <p className="text-sm font-medium">Done. What is next for {t.student}?</p>
      <input autoFocus aria-label="Next step" placeholder="Next step, e.g. Call parent about deposit" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
      <div className="flex flex-wrap gap-2">
        {days.map((d, i) => (
          <button key={d.label} type="button" aria-pressed={i === day} onClick={() => setDay(i)}
            className={`min-h-10 rounded-lg border px-3 text-sm ${i === day ? "border-navy bg-navy font-medium text-white" : "border-slate-300 bg-white text-navy"}`}>{d.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !title.trim()} className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-dark disabled:opacity-50">Save next step</button>
        <button type="button" disabled={busy} onClick={skip} className={ghost}>No next step</button>
        <button type="button" disabled={busy} onClick={undo} className={ghost}>Undo</button>
      </div>
    </form>
  );
}
