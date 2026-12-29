"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { btn, btnSmall } from "@/components/buttons";
import { DeleteButton } from "@/components/delete-button";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { ErrorBox } from "@/components/messages";
import { deleteReply, markSeen, saveReply } from "./actions";
import type { From } from "./shared";

export type Reply = { id: string; mine: boolean; who: string; at: string; body: string; edited: boolean };

// One reply. People change and delete only their own.
export function ReplyRow({ workId, r, from }: { workId: string; r: Reply; from: From }) {
  const [edit, setEdit] = useState(false);
  return (
    <div className="border-b border-slate-100 py-3 last:border-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-[13px] text-slate-500"><b className="font-semibold text-slate-900">{r.who}</b> · {r.at}{r.edited ? " · edited" : ""}</div>
        {r.mine && !edit && (
          <span className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setEdit(true)} className={btnSmall}>Edit</button>
            <DeleteButton action={deleteReply} fields={{ id: workId, reply_id: r.id, from }} question="Delete this reply?" small />
          </span>
        )}
      </div>
      {edit ? <ReplyForm workId={workId} from={from} reply={r} onCancel={() => setEdit(false)} /> : <p className="mt-1 text-sm break-words whitespace-pre-wrap text-slate-800">{r.body}</p>}
    </div>
  );
}

export function ReplyForm({ workId, from, reply, onCancel }: { workId: string; from: From; reply?: Reply; onCancel?: () => void }) {
  const [err, action, busy] = useActionState(saveReply, null);
  return (
    <form className="mt-2 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <input type="hidden" name="id" value={workId} /><input type="hidden" name="from" value={from} />
      {reply && <input type="hidden" name="reply_id" value={reply.id} />}
      <Field label={reply ? "Edit your reply" : "Reply"}><textarea name="body" required rows={2} maxLength={4000} defaultValue={reply?.body} placeholder="Write a reply" className={inputCls} /></Field>
      <ErrorBox>{err}</ErrorBox>
      <div className="flex justify-end gap-2">
        {onCancel && <button type="button" onClick={onCancel} className={btn}>Cancel</button>}
        <Submit busy={busy}>{reply ? "Save changes" : "Reply"}</Submit>
      </div>
    </form>
  );
}

// Tells the database that this person has opened the work, so its replies stop counting as new.
export function MarkSeen({ id }: { id: string }) {
  useEffect(() => { void markSeen(id); }, [id]);
  return null;
}
