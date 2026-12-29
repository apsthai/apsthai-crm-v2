"use client";

import { useActionState, useState } from "react";
import { btnSmall } from "@/components/buttons";
import { DeleteButton } from "@/components/delete-button";
import { Submit } from "@/components/submit";
import { type LoginState, manageLogin } from "./actions";


// The buttons for one person, and the new password shown once after create or reset.
export function LoginActions({ staffId, username, hasLogin, active, isMe }:
  { staffId: string; username: string; hasLogin: boolean; active: boolean; isMe: boolean }) {
  const [state, action] = useActionState<LoginState, FormData>(manageLogin, { error: null, password: null, done: null });
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try { await navigator.clipboard.writeText(`Username: ${username}\nPassword: ${state.password}`); setCopied(true); } catch { /* copy by hand */ }
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-1.5">
        {!hasLogin && (
          <form action={action}>
            <input type="hidden" name="staff_id" value={staffId} />
            <input type="hidden" name="action" value="create_login" />
            <Submit small>Create login</Submit>
          </form>
        )}
        {hasLogin && active && (
          <DeleteButton key={`p${state.password}`} plain small action={action} fields={{ staff_id: staffId, action: "reset_password" }} label="Reset password"
            confirm="Yes, reset password" question={<>Make a new password for <b>{username}</b>? The old one stops working.</>} />
        )}
        {hasLogin && !isMe && (
          <DeleteButton key={`a${active}`} plain={!active} small action={action} fields={{ staff_id: staffId, action: "set_active", active: active ? "0" : "1" }}
            label={active ? "Switch off" : "Switch on"} confirm={active ? "Yes, switch off" : "Yes, switch on"}
            question={active ? `${username} will not be able to sign in. Their cases and points stay.` : `${username} can sign in again.`} />
        )}
      </div>

      {state.error && <p role="alert" className="text-[13px] text-brand-red">{state.error}</p>}
      {state.done && !state.password && <p role="status" className="text-[13px] text-emerald-700">{state.done}.</p>}
      {state.password && (
        <div role="status" className="w-full max-w-xs rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-left text-[13px]">
          <p className="font-medium text-emerald-900">{state.done}. Send this to {username} now: it is shown only once.</p>
          <p className="mt-1.5 font-mono text-sm text-slate-900">Username: {username}<br />Password: {state.password}</p>
          <button type="button" onClick={copy} className={`${btnSmall} mt-2`}>{copied ? "Copied" : "Copy"}</button>
        </div>
      )}
    </div>
  );
}
