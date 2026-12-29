"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { btn, btnMain, btnSmall } from "@/components/buttons";
import { inputCls } from "@/components/fields";
import { Empty, ErrorBox } from "@/components/messages";
import { Pill } from "@/components/pill";
import { WhenPick } from "@/components/when-pick";
import { addDays, fmtDate, nextDays } from "@/lib/dates";
import { accept, type Kind, moveTask, nextStep, tick } from "./actions";

export type Todo = {
  key: string; kind: Kind; id: string; title: string; sub: string; href: string; due: string; late: boolean;
  caseId: string | null; student: string | null; fresh?: boolean; // fresh: sent to you and not accepted yet
  to?: string | null; note?: string; // to: who gets the next step, if not me. note: a red label
};
const wide = "flex-1 whitespace-nowrap sm:flex-none";
type Row = { item: Todo; step: "ask" | "done" | "moved"; next?: string; when?: string };

// "tomorrow", "in 3 days", "next week" or the date.
export const whenWord = (iso: string, today: string) => nextDays(today).find((d) => d.date === iso)?.label.toLowerCase() ?? fmtDate(iso);

// Every line has buttons with words, no tick box (owner, 29 Dec 2026). Work that was just sent is accepted first.
// A task that is marked as done then asks for the next step, so the case does not get forgotten. Used by Today and Reminders.
export function TodoList({ items, today, empty, move = false }: { items: Todo[]; today: string; empty?: string; move?: boolean }) {
  const [acted, setActed] = useState<Record<string, Row>>({});
  const [moving, setMoving] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  // A ticked line stays until the page is opened again, also when the list behind it is loaded again.
  const shown = [...items, ...Object.values(acted).map((r) => r.item).filter((i) => !items.some((x) => x.key === i.key))];
  const put = (k: string, r: Row | null) => setActed((m) => { const n = { ...m }; if (r) n[k] = r; else delete n[k]; return n; });
  const run = (f: () => Promise<string | null>, ok: () => void) => start(async () => { const e = await f(); setErr(e); if (!e) ok(); });

  if (!shown.length) return empty ? <Empty>{empty}</Empty> : null;
  return (
    <ul className="flex flex-col">
      {err && <li className="mb-2"><ErrorBox>{err}</ErrorBox></li>}
      {shown.map((t) => {
        const r = acted[t.key];
        const undo = () => run(() => tick(t.kind, t.id, false), () => put(t.key, null));
        return (
          <li key={t.key} className="border-b border-slate-100 last:border-0">
            {!r ? (
              <>
                <div className="flex flex-wrap items-center gap-x-3 py-1">
                  <Link href={t.href} className="group min-w-0 flex-1 py-2 text-sm">
                    <span className="block font-medium break-words text-navy group-hover:underline">{t.title}</span>
                    <span className="block text-[13px] text-slate-500">{t.sub}</span>
                  </Link>
                  {t.fresh && <Pill tone="yellow">New</Pill>}
                  {t.note && <Pill tone="red" className="order-last sm:order-none">{t.note}</Pill>}
                  <span className={`flex-none text-right text-[13px] ${t.late ? "font-semibold text-brand-red" : "text-slate-500"}`}>{t.due}</span>
                  <span className="flex w-full gap-2 pb-2 sm:w-auto sm:py-1.5">
                    {t.fresh
                      ? <button type="button" disabled={busy} onClick={() => run(() => accept(t.id), () => {})} className={`${btnMain} ${wide}`}>Accept</button>
                      : <button type="button" data-edit disabled={busy} aria-label={`Mark as done: ${t.title}`}
                          onClick={() => run(() => tick(t.kind, t.id, true), () => { setMoving(null); put(t.key, { item: t, step: t.kind === "task" && t.caseId ? "ask" : "done" }); })} className={`${btn} ${wide}`}>Mark as done</button>}
                    {move && <button type="button" data-edit disabled={busy} aria-expanded={moving === t.key} aria-label={`Move: ${t.title}`} onClick={() => setMoving(moving === t.key ? null : t.key)} className={`${btn} ${wide}`}>Move</button>}
                    <Link href={t.href} aria-label={`Open: ${t.title}`} className={`${btn} ${wide}`}>Open</Link>
                  </span>
                </div>
                {moving === t.key && <Move today={today} busy={busy} cancel={() => setMoving(null)}
                  save={(d) => run(() => moveTask(t.id, d), () => { setMoving(null); put(t.key, { item: t, step: "moved", when: whenWord(d, today) }); })} />}
              </>
            ) : r.step === "ask" ? <Ask today={today} student={t.student} busy={busy} undo={undo}
              skip={() => put(t.key, { item: t, step: "done" })}
              save={(title, d) => run(() => nextStep(t.caseId!, title, d, t.to), () => put(t.key, { item: t, step: "done", next: title, when: whenWord(d, today) }))} /> : (
              <div className="flex items-center gap-3 py-2.5 text-sm">
                <span aria-hidden="true" className="flex size-[22px] flex-none items-center justify-center rounded-md bg-navy text-xs text-white">✓</span>
                <span className="min-w-0 flex-1">{r.step === "moved" ? `Moved: ${t.title} · ${r.when}` : r.next ? `Next: ${r.next} · ${r.when}` : `Done: ${t.title}`}
                  <span className="block text-[13px] text-slate-500">{t.student}</span></span>
                {r.step === "done" && !r.next && <button type="button" disabled={busy} onClick={undo} className={btnSmall}>Undo</button>}
                <Link href={t.href} aria-label={`Open: ${t.title}`} className={btnSmall}>Open</Link>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Move({ today, busy, save, cancel }: { today: string; busy: boolean; save: (d: string) => void; cancel: () => void }) {
  const [day, setDay] = useState(addDays(today, 3));
  return (
    <div className="mb-2 flex flex-col gap-2.5 rounded-lg bg-navy-50 p-3">
      <p className="text-sm font-medium">Move it to when?</p>
      <WhenPick today={today} onChange={setDay} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => save(day)} className={btnMain}>Move</button>
        <button type="button" onClick={cancel} className={btn}>Cancel</button>
      </div>
    </div>
  );
}

// Asked every time a task is marked as done: on Today, Reminders and the case page.
export function Ask({ today, student, busy, save, skip, undo }: { today: string; student: string | null; busy: boolean; save: (title: string, day: string) => void; skip: () => void; undo: () => void }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(addDays(today, 3));
  return (
    <form className="my-2 flex flex-col gap-2.5 rounded-lg bg-navy-50 p-3" onSubmit={(e) => { e.preventDefault(); if (title.trim()) save(title.trim(), day); }}>
      <p className="text-sm font-medium">Done. What is next for {student ?? "this case"}?</p>
      <input autoFocus aria-label="Next step" placeholder="Next step, e.g. Call parent about deposit" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
      <WhenPick today={today} onChange={setDay} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !title.trim()} className={btnMain}>Save next step</button>
        <button type="button" disabled={busy} onClick={skip} className={btn}>No next step</button>
        <button type="button" disabled={busy} onClick={undo} className={btn}>Undo</button>
      </div>
    </form>
  );
}
