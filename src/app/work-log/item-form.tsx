"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { DatePick } from "@/components/date-pick";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { saveItem } from "./actions";

export type FormType = {
  id: string; name: string; unit: string; date_label: string; has_link: boolean; counts_many: boolean;
  rates: { rate: number; from_date: string }[]; usual: string[];
};
export type FormItem = { id: string; name: string; date: string; link: string | null; title: string | null; qty: number; rate: number; staff: string[] };

export function ItemForm({ type, item, date: date0, staff, admin, cancelHref }: {
  type: FormType; item?: FormItem; date: string; staff: { id: string; codename: string }[]; admin: boolean; cancelHref: string;
}) {
  const [error, action, busy] = useActionState(saveItem, null);
  const [date, setDate] = useState(item?.date ?? date0);
  const [link, setLink] = useState(item?.link ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [qty, setQty] = useState(item ? String(item.qty) : "");
  const [typed, setTyped] = useState<string | null>(item ? String(item.rate) : null); // null = the usual rate on that date
  const [who, setWho] = useState<string[]>(item?.staff ?? type.usual);
  const [all, setAll] = useState(false);
  const usual = type.rates.filter((r) => r.from_date <= date).sort((a, b) => b.from_date.localeCompare(a.from_date))[0]?.rate;
  const rate = typed ?? (usual === undefined ? "" : String(usual));
  const shown = staff.filter((p) => all || type.usual.includes(p.id) || who.includes(p.id));
  const split = who.length > 1 ? `split equally by ${who.length}` : who.length ? "1 person" : "nobody yet";
  const toggle = (id: string) => setWho(who.includes(id) ? who.filter((x) => x !== id) : [...who, id]);

  // Sent by hand: React clears a form after its action, which would blank the date boxes when there is an error to fix.
  const send = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };

  return (
    <form onSubmit={send} className="flex flex-col gap-4">
      <input type="hidden" name="type" value={type.id} />
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-slate-600">{type.date_label}</span>
          <DatePick name="date" defaultValue={date} label={type.date_label} onChange={setDate} />
        </div>
        {type.has_link && (
          <Field label="Link" className="flex-[2_1_260px]">
            <input name="link" type="url" value={link} onChange={(e) => setLink(e.target.value)} required placeholder="https://..." className={inputCls} />
          </Field>
        )}
        <Field label={type.has_link ? "Title (optional)" : "Note (optional)"} className="flex-[1_1_180px]">
          <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputCls} />
        </Field>
        {type.counts_many && (
          <Field label="How many" className="w-24"><input name="qty" value={qty} onChange={(e) => setQty(e.target.value)} required inputMode="numeric" placeholder="0" className={inputCls} /></Field>
        )}
        {admin ? (
          <Field label="THB each" className="w-28"><input name="rate" value={rate} onChange={(e) => setTyped(e.target.value)} required inputMode="decimal" className={inputCls} /></Field>
        ) : (
          <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">THB each</span><span className="py-2 text-sm font-semibold">{rate || "Not set"}</span></div>
        )}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-[13px] font-medium text-slate-600">Who receives it: {split}</legend>
          <div className="flex flex-wrap items-center gap-2">
            {shown.map((p) => (
              <label key={p.id} className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <input type="checkbox" name="staff" value={p.id} checked={who.includes(p.id)} onChange={() => toggle(p.id)} className="size-4" />{p.codename}
              </label>
            ))}
            <button type="button" data-edit onClick={() => setAll(!all)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-[13px] text-navy hover:border-navy">{all ? "Show fewer" : "+ Someone else"}</button>
          </div>
        </fieldset>
        <span className="flex gap-2">
          {item && <Link href={cancelHref} scroll={false} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-600">Cancel</Link>}
          <Submit busy={busy}>{item ? "Save changes" : "Add"}</Submit>
        </span>
      </div>
      {error && <p role="alert" className="text-[13px] text-brand-red">{error}</p>}
    </form>
  );
}
