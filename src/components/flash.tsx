// What the last step did. A server action passes the word in the URL: ok=1 is a save, the others are below.
const WORDS: Record<string, string> = {
  deleted: "Deleted.", removed: "Removed.", cancelled: "Cancelled.", sent: "Sent.", done: "Marked as done.", accepted: "Accepted.",
  reopened: "Opened again.", passed: "Passed on.", asked: "Sent. Waiting for an answer.", approved: "Approved.", rejected: "Rejected.", undone: "Undone.",
};

export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (err) return <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-brand-red">Could not save: {err}</p>;
  if (ok) return <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{WORDS[ok] ?? "Saved."}</p>;
  return null;
}
