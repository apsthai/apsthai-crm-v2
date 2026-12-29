"use client";

import { useState } from "react";
import { btn, btnRed, btnRedSmall, btnSmall } from "./buttons";
import { Submit } from "./submit";

// Delete with a second click to confirm, on the same spot. Shown only for rows nothing else uses yet. Any other step that needs a
// second click (cancel, remove, undo) uses it too, with its own label and "Yes, ..." words; plain is for a step that is not red.
// Normal mode makes its own small form; inForm mode sits inside another form and needs a bound action.
export function DeleteButton({ action, fields = {}, label = "Delete", question, inForm = false, small = false, confirm = "Yes, delete", plain = false, look }: {
  action: (fd: FormData) => void | Promise<void>; fields?: Record<string, string>; label?: string; question: React.ReactNode;
  inForm?: boolean; small?: boolean; confirm?: string; plain?: boolean; look?: string; // look: the first button as a line in a menu
}) {
  const [sure, setSure] = useState(false);
  const white = small ? btnSmall : btn, red = plain ? white : small ? btnRedSmall : btnRed;
  if (!sure) return <button type="button" data-edit onClick={() => setSure(true)} className={look ?? red}>{label}</button>;
  const body = (
    <span className={`inline-flex flex-wrap items-center gap-2 text-left text-[13px] text-slate-600 ${look ? "px-3 py-2" : ""}`}>
      <span>{question}</span>
      <span className="inline-flex flex-wrap gap-2">
        {inForm
          ? <button formAction={action} className={red}>{confirm}</button>
          : <Submit variant={plain ? "primary" : "danger"} small={small}>{confirm}</Submit>}
        <button type="button" onClick={() => setSure(false)} className={white}>No</button>
      </span>
    </span>
  );
  if (inForm) return body;
  return (
    <form action={action} className="inline">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {body}
    </form>
  );
}
