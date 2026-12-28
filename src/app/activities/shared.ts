// Shared by the Activities pages.
export type State = "open" | "waiting" | "ready" | "closed";
export const STATES: Record<State, [string, string]> = {
  open: ["Open", "bg-navy-50 text-navy"],
  waiting: ["Waiting for costs", "bg-amber-50 text-amber-800"],
  ready: ["Ready to close", "bg-emerald-50 text-emerald-700"],
  closed: ["Closed", "bg-slate-200 text-slate-700"],
};
// One row of activity_list(). The money is null for someone who is not on the activity.
export type ActivityRow = {
  id: string; name: string; type_id: string; type: string; from_date: string; to_date: string; closed_month: string | null; state: State;
  people: string[]; supervisor: string | null; sees: boolean; income_gross: number | null; income_net: number | null; cost_counted: number | null;
  profit: number | null; bills_waiting: number; cost_lines: number | null; team_paid: string | null; supervisor_paid: string | null;
};
export type TypeOption = { id: string; name: string; teamPct: number; supervisorId: string | null; supervisorPct: number; usual: string[] };
export type Person = { id: string; codename: string };

export const baht = (n: number) => `${n < 0 ? "-" : ""}฿${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
