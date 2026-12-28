import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell, Card } from "@/components/app-shell";
import { Flash } from "@/components/flash";
import { getMe, seesAll } from "@/lib/auth";
import { addMonths, fmtDate, monthStart, todayBangkok } from "@/lib/dates";
import { type Activity, ActivityForm, type Sched } from "../activity-form";
import { loadChoices } from "../load";
import { type ActivityRow, STATES } from "../shared";

type Row = {
  id: string; name: string; type_id: string; selling_price: number | null; from_date: string; to_date: string; all_costs_in: boolean; team_pct: number;
  supervisor_id: string | null; supervisor_pct: number; closed_month: string | null; team_thb: number | null; supervisor_thb: number | null;
  supervisor: { id: string; codename: string } | null;
  people: { staff_id: string; amount: number | null; staff: { codename: string } }[];
  costs: { id: string; seq: number; label: string; paid_thb: number; vat: boolean }[];
};

export default async function ActivityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sp = await searchParams;
  const today = todayBangkok();
  const listRes = await sb.rpc("activity_list").eq("id", id).maybeSingle();
  if (listRes.error) throw new Error(listRes.error.message);
  const top = listRes.data as ActivityRow | null;
  if (!top) notFound();
  const [label, look] = STATES[top.state];
  const back = <Link href="/activities" className="-mb-3 text-sm text-navy hover:underline">← Activities</Link>;
  const head = (
    <div>
      <h1 className="text-2xl font-semibold break-words text-slate-900">{top.name}</h1>
      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${look}`}>{label}</span>
    </div>
  );

  // Not on this activity: what it is and who is on it, no money.
  if (!top.sees) return (
    <AppShell active="/activities">
      {back}{head}
      <Card title="Details">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-slate-500">Type</dt><dd>{top.type}</dd>
          <dt className="text-slate-500">Dates</dt><dd>{fmtDate(top.from_date)} to {fmtDate(top.to_date)}</dd>
          <dt className="text-slate-500">Team</dt><dd>{top.people.join(", ") || "Not chosen yet"}</dd>
        </dl>
        <p className="mt-4 text-[13px] text-slate-500">Only the team of this activity sees its money.</p>
      </Card>
    </AppShell>
  );

  const [rowRes, moneyRes, lockRes, schedRes, busyRes, choices] = await Promise.all([
    sb.from("activities").select(`id, name, type_id, selling_price, from_date, to_date, all_costs_in, team_pct, supervisor_id, supervisor_pct, closed_month, team_thb, supervisor_thb,
      supervisor:staff!activities_supervisor_id_fkey(id, codename),
      people:activity_people(staff_id, amount, staff:staff!activity_people_staff_id_fkey(codename)), costs:activity_costs(id, seq, label, paid_thb, vat)`).eq("id", id).single(),
    sb.rpc("activity_money", { p_id: id }),
    sb.rpc("activity_locked", { p_id: id }),
    sb.from("payout_schedules").select("cycle, period_start, period_end, pay_date").in("cycle", ["next_month", "quarterly"]).gte("period_end", addMonths(today, -6)).order("period_start"),
    // Rounds already checked: a share goes to the next open one.
    seesAll(me) ? sb.from("payouts").select("pay_date").eq("recipient_type", "staff").neq("status", "draft").gte("pay_date", addMonths(today, -6)) : Promise.resolve({ data: [], error: null }),
    loadChoices(sb, today, top.type_id),
  ]);
  for (const r of [rowRes, moneyRes, lockRes, schedRes, busyRes]) if (r.error) throw new Error(r.error.message);
  const a = rowRes.data as unknown as Row;
  const closed = !!a.closed_month;
  // Someone who left since then stays in the list of a closed activity, and drops off an open one.
  const staff = [...choices.staff];
  if (closed) for (const p of [...a.people.map((x) => ({ id: x.staff_id, codename: x.staff.codename })), ...(a.supervisor ? [a.supervisor] : [])]) if (!staff.some((s) => s.id === p.id)) staff.push(p);
  staff.sort((x, y) => x.codename.localeCompare(y.codename));
  const known = new Set(staff.map((s) => s.id));
  const gone = closed ? [] : [...new Set([...a.people.filter((p) => !known.has(p.staff_id)).map((p) => p.staff.codename), ...(a.supervisor && !known.has(a.supervisor.id) ? [a.supervisor.codename] : [])])];
  const activity: Activity = {
    id: a.id, name: a.name, type: a.type_id, price: a.selling_price === null ? null : Number(a.selling_price), from: a.from_date, to: a.to_date, allCosts: a.all_costs_in,
    teamPct: Number(a.team_pct), people: (closed ? a.people.filter((p) => p.amount !== null) : a.people).map((p) => p.staff_id).filter((x) => known.has(x)),
    supervisor: a.supervisor_id && known.has(a.supervisor_id) ? a.supervisor_id : null, supervisorPct: Number(a.supervisor_pct),
    costs: [...a.costs].sort((x, y) => x.seq - y.seq).map((c) => ({ id: c.id, label: c.label, paid: Number(c.paid_thb), vat: c.vat })),
    closed: a.closed_month ? { month: a.closed_month, team: Number(a.team_thb), supervisor: Number(a.supervisor_thb), teamPaid: top.team_paid, supervisorPaid: top.supervisor_paid, locked: !!lockRes.data } : null,
    ...(moneyRes.data as Pick<Activity, "income" | "bills">),
  };
  const busy = new Set((busyRes.data ?? []).map((p) => p.pay_date as string));
  const months = [-1, 0, 1, 2, 3].map((n) => addMonths(monthStart(today), n));

  return (
    <AppShell active="/activities">
      {back}
      <Flash ok={sp.ok} err={sp.err} />
      {gone.length > 0 && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{gone.join(", ")} {gone.length === 1 ? "has" : "have"} left, so {gone.length === 1 ? "this name is" : "these names are"} taken off this activity.</p>}
      <ActivityForm key={JSON.stringify(activity)} activity={activity} head={head} types={choices.types} staff={staff} today={today} canEdit={me.role === "admin"} office={seesAll(me)}
        schedules={((schedRes.data ?? []) as Sched[]).filter((s) => !busy.has(s.pay_date))} months={months} />
    </AppShell>
  );
}
