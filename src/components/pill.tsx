// One label for a state, in five colours that always mean the same (owner, 30 Dec 2026):
// red = past its date, yellow = waiting, blue = being done, green = done or paid, grey = closed or not in use.
export type Tone = "red" | "yellow" | "blue" | "green" | "grey";
export const TONE: Record<Tone, string> = {
  red: "bg-red-50 text-brand-red", yellow: "bg-amber-50 text-amber-800", blue: "bg-navy-50 text-navy",
  green: "bg-emerald-50 text-emerald-700", grey: "bg-slate-100 text-slate-600",
};

export function Pill({ tone, children, className = "" }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[tone]} ${className}`}>{children}</span>;
}
