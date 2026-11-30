import { Card } from "@/components/app-shell";
import { Field, inputCls } from "@/components/fields";
import { Submit } from "@/components/submit";
import { DatePick } from "@/components/date-pick";
import { DeleteButton } from "@/components/delete-button";
import { fmtDate } from "@/lib/dates";
import { addNote, deleteNote, updateNote } from "./actions";

export type Note = { id: string; body: string; talked_on: string; talked_with: string | null; created_at: string; created_by: string | null };

const WITH: [string, string][] = [["student", "Student"], ["mother", "Mother"], ["father", "Father"], ["guardian", "Guardian"], ["school", "School"], ["other", "Other"]];
const withWord = (w: string | null) => WITH.find((x) => x[0] === w)?.[1];
const HINT = "No ID card numbers or health details.";

function WithSelect({ value }: { value?: string | null }) {
  return (
    <select name="talked_with" aria-label="Talked with" defaultValue={value ?? ""} className={`${inputCls} !w-auto`}>
      <option value="">Talked with (optional)</option>
      {WITH.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function NoteRow({ n, caseId, meId, isAdmin, who }: { n: Note; caseId: string; meId: string; isAdmin: boolean; who: Map<string, string> }) {
  const mine = n.created_by === meId;
  return (
    <div className="border-b border-slate-100 py-2.5 text-sm last:border-0">
      <div className="text-[13px] text-slate-500">
        {fmtDate(n.talked_on)}{withWord(n.talked_with) ? ` · with ${withWord(n.talked_with)}` : ""} · {n.created_by ? who.get(n.created_by) ?? "Someone" : "System"}
      </div>
      <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-800">{n.body}</p>
      {(mine || isAdmin) && (
        <div className="mt-1.5 flex flex-wrap items-start gap-2">
          {mine && (
            // The key changes after a save, so the box comes back closed.
            <details key={`${n.body}|${n.talked_on}|${n.talked_with}`} className="w-full text-[13px]">
              <summary className="cursor-pointer text-navy" data-edit>Edit</summary>
              <form action={updateNote} className="mt-2 flex flex-col gap-2">
                <input type="hidden" name="case_id" value={caseId} />
                <input type="hidden" name="note_id" value={n.id} />
                <textarea name="body" required rows={4} maxLength={4000} defaultValue={n.body} aria-label="Note" className={inputCls} />
                <div className="flex flex-wrap gap-2"><DatePick name="talked_on" defaultValue={n.talked_on} label="Date talked" /><WithSelect value={n.talked_with} /></div>
                <div><Submit variant="ghost">Save</Submit></div>
              </form>
            </details>
          )}
          <DeleteButton action={deleteNote} fields={{ case_id: caseId, note_id: n.id }} label="Delete" small question="Delete this note?" />
        </div>
      )}
    </div>
  );
}

// Notes: what was talked about on the case. Top of the right column (Milk's feedback, approved 30 Nov 2026).
export function NotesCard({ notes, caseId, meId, isAdmin, canAdd, today, who }: {
  notes: Note[]; caseId: string; meId: string; isAdmin: boolean; canAdd: boolean; today: string; who: Map<string, string>;
}) {
  const first = notes.slice(0, 3);
  const rest = notes.slice(3);
  return (
    <Card title="Notes" sub="What was talked about. Not a task.">
      {notes.length === 0 && <p className="text-sm text-slate-400">No notes yet.</p>}
      {first.map((n) => <NoteRow key={n.id} n={n} caseId={caseId} meId={meId} isAdmin={isAdmin} who={who} />)}
      {rest.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer py-1 text-navy">See all ({notes.length})</summary>
          {rest.map((n) => <NoteRow key={n.id} n={n} caseId={caseId} meId={meId} isAdmin={isAdmin} who={who} />)}
        </details>
      )}
      {canAdd && (
        <form action={addNote} className="mt-3 flex flex-col gap-2">
          <input type="hidden" name="case_id" value={caseId} />
          <Field label="New note">
            <textarea name="body" required rows={3} maxLength={4000} className={inputCls}
              placeholder={`e.g. Mother called about boarding houses, will decide next week. ${HINT}`} />
          </Field>
          <div className="flex flex-wrap gap-2"><DatePick name="talked_on" defaultValue={today} label="Date talked" /><WithSelect /></div>
          <div><Submit>Add note</Submit></div>
        </form>
      )}
    </Card>
  );
}
