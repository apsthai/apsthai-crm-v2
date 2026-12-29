"use client";

import { useState } from "react";
import { inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { WhenPick } from "@/components/when-pick";

// The next step of a case that has none. When and who show once something is typed, so a long list stays short.
export function AddStep({ student, today, people }: { student: string; today: string; people: { id: string; name: string }[] }) {
  const [title, setTitle] = useState("");
  return (
    <>
      <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Next step, e.g. Call parent about deposit" aria-label={`Next step for ${student}`} className={`${inputCls} flex-[1_1_300px] !w-auto`} />
      <div className={title.trim() ? "flex w-full flex-wrap items-center gap-2 rounded-lg bg-navy-50 p-3" : "hidden"}>
        <WhenPick today={today} />
        {people.length > 1 ? (
          <select name="assigned_to" aria-label="Who does it" defaultValue={people[0].id} className={`${inputCls} !w-auto`}>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        ) : <input type="hidden" name="assigned_to" value={people[0]?.id ?? ""} />}
        <Submit className="ml-auto">Add step</Submit>
      </div>
    </>
  );
}
