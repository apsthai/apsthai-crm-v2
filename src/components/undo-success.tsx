import { undoSuccess } from "@/app/approvals/actions";
import { DeleteButton } from "@/components/delete-button";

// Admin only: put a successful case back in progress.
export function UndoButton({ caseId, back, look }: { caseId: string; back?: string; look?: string }) {
  return <DeleteButton action={undoSuccess} fields={{ case_id: caseId, ...(back ? { back } : {}) }} label="Undo success" confirm="Yes, undo success" small={!look} look={look}
    question="The case goes back to in progress, its points are removed and amounts not yet invoiced are cancelled." />;
}
