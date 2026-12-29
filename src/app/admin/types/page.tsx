import Link from "next/link";
import { redirect } from "next/navigation";
import { btn, btnMain, btnSmall, formEnd } from "@/components/buttons";
import { AppShell } from "@/components/app-shell";
import { DatePick } from "@/components/date-pick";
import { DeleteButton } from "@/components/delete-button";
import { Field, inputCls } from "@/components/fields";
import { Flash } from "@/components/flash";
import { Submit } from "@/components/submit";
import { getMe, notLeft, seesAll } from "@/lib/auth";
import { fmtDate, todayBangkok } from "@/lib/dates";
import { Pill } from "@/components/pill";
import { baht } from "@/lib/fin";
import { stickyEdit, stickyName } from "@/components/table";
import { AdminHeader } from "../tabs";
import { addPerson, deleteRate, deleteType, removePerson, saveActivityType, savePieceType, saveRate, setOff } from "./actions";

type Person = { id: string; staff: { id: string; codename: string; leaving_date: string | null } };
type Rate = { id: string; rate: number; from_date: string };
type Activity = { id: string; name: string; team_pct: number; supervisor_id: string | null; supervisor_pct: number; off_from: string | null; people: Person[]; activities: { count: number }[] };
type Piece = {
  id: string; name: string; unit: string; date_label: string; has_link: boolean; counts_many: boolean; admin_only: boolean;
  cycle: string; off_from: string | null; people: Person[]; rates: Rate[]; work_items: { count: number }[];
};
type Staff = { id: string; codename: string };

const ghost = btnSmall;
const th = "border-b border-slate-200 px-5 py-2.5 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase";
const td = "border-b border-slate-100 px-5 py-3 align-top";

// Lists the owner edits himself: activity types, and work that is paid per piece (each one is a tab in Work log).
export default async function TypesPage({ searchParams }: { searchParams: Promise<{ edit?: string; rate?: string; ok?: string; err?: string }> }) {
  const { supabase: sb, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const sp = await searchParams;
  const today = todayBangkok();
  const [actRes, pieceRes, staffRes] = await Promise.all([
    sb.from("activity_types").select("id, name, team_pct, supervisor_id, supervisor_pct, off_from, activities(count), people:activity_type_people(id, staff:staff!activity_type_people_staff_id_fkey(id, codename, leaving_date))")
      .order("sort_order").order("created_at"),
    sb.from("piece_types").select("id, name, unit, date_label, has_link, counts_many, admin_only, cycle, off_from, people:piece_type_people(id, staff:staff!piece_type_people_staff_id_fkey(id, codename, leaving_date)), rates:piece_rates(id, rate, from_date), work_items(count)")
      .order("sort_order").order("created_at"),
    sb.from("staff").select("id, codename").eq("active", true).eq("role", "staff").or(notLeft(today)).order("codename"),
  ]);
  for (const r of [actRes, pieceRes, staffRes]) if (r.error) throw new Error(r.error.message);
  const staff = (staffRes.data ?? []) as Staff[];
  // Someone who has left drops off the lists by themselves.
  const stay = (ps: Person[]) => ps.filter((p) => !p.staff.leaving_date || p.staff.leaving_date > today).sort((a, b) => a.staff.codename.localeCompare(b.staff.codename));
  const activities = ((actRes.data ?? []) as unknown as Activity[]).map((a) => ({ ...a, people: stay(a.people) }));
  const pieces = ((pieceRes.data ?? []) as unknown as Piece[]).map((p) => ({
    ...p, people: stay(p.people), rates: [...p.rates].sort((a, b) => b.from_date.localeCompare(a.from_date)),
  }));
  const who = new Map(staff.map((x) => [x.id, x.codename]));
  const names = (ps: Person[]) => ps.map((p) => p.staff.codename).join(", ");
  const nowRate = (p: Piece) => p.rates.find((r) => r.from_date <= today) ?? p.rates[p.rates.length - 1];
  const editA = activities.find((a) => a.id === sp.edit);
  const editP = pieces.find((p) => p.id === sp.edit);
  const used = editP ? new Set((await Promise.all(editP.rates.map(async (r) =>
    (await sb.rpc("piece_rate_used", { p_type: editP.id, p_from: r.from_date })).data ? r.id : null))).filter(Boolean) as string[]) : new Set<string>();
  const adding = sp.edit === "new-activity" ? "activity" : sp.edit === "new-piece" ? "piece" : null;

  const editLink = (id: string, name: string) => sp.edit === id
    ? <Link href="/admin/types" scroll={false} className={ghost}>Close</Link>
    : <Link href={`/admin/types?edit=${id}`} scroll={false} data-edit aria-label={`Edit ${name}`} className={ghost}>Edit</Link>;
  const offTag = (off: string | null) => off && (
    <Pill tone="grey" className="ml-2">{off <= today ? "Off since" : "Off from"} {fmtDate(off)}</Pill>
  );

  return (
    <AppShell active="/admin/types">
      <AdminHeader active="/admin/types" />
      <Flash ok={sp.ok} err={sp.err} />

      <section className="rounded-xl border border-slate-200 bg-white">
        <Head title="Activity types" sub="Shown when a new activity is opened. Everything here is a starting value and can be changed on each activity."
          add="+ Add activity type" href="/admin/types?edit=new-activity" />
        {adding === "activity" && <Panel title="New activity type"><ActivityForm staff={staff} /></Panel>}
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead><tr className="bg-white">{["Type", "Team share", "Usual team", "Supervisor", ""].map((h, i) => <th key={i} className={`${th} ${i === 0 ? stickyName : i === 4 ? stickyEdit : ""}`}>{h}</th>)}</tr></thead>
            <tbody>
              {activities.map((a) => [
                <tr key={a.id} className={editA?.id === a.id ? "bg-slate-50" : "bg-white"}>
                  <td className={`${td} font-semibold text-slate-900 ${stickyName}`}>{a.name}{offTag(a.off_from)}</td>
                  <td className={td}>{Number(a.team_pct)}% of profit</td>
                  <td className={td}>{names(a.people) || "Chosen each time"}</td>
                  <td className={td}>Off, can be added{a.supervisor_id && who.has(a.supervisor_id) ? <span className="block text-[13px] text-slate-500">Usual: {who.get(a.supervisor_id)}, {Number(a.supervisor_pct)}%</span> : null}</td>
                  <td className={`${td} text-right ${stickyEdit}`}>{editLink(a.id, a.name)}</td>
                </tr>,
                editA?.id === a.id && (
                  <tr key={`${a.id}-e`}><td colSpan={5} className="border-b border-slate-200 bg-slate-50 p-0">
                    <Panel row title={`Edit: ${a.name}`}>
                      <ActivityForm staff={staff} a={a} />
                      <div className="grid gap-5 md:grid-cols-2">
                        <People kind="activity" typeId={a.id} people={a.people} staff={staff} sub="Ticked for you on a new activity, where anyone can be added or taken off." />
                        <OffOrDelete kind="activity" id={a.id} name={a.name} off={a.off_from} today={today} usedBy={a.activities[0]?.count ?? 0} unit={["activity", "activities"]} />
                      </div>
                    </Panel>
                  </td></tr>
                ),
              ])}
              {!activities.length && <tr><td colSpan={5} className={`${td} text-slate-500`}>No activity types yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3.5 text-[13px] text-slate-500">Paid by the month the activity is closed. A supervisor is added on the activity and paid every 3 months.</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <Head title="Paid per piece" sub="Each type here gets its own tab in Work log." add="+ Add piece type" href="/admin/types?edit=new-piece" />
        {adding === "piece" && <Panel title="New piece type"><PieceForm today={today} /></Panel>}
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead><tr className="bg-white">{["Type", "Rate", "Who receives it", "Paid", ""].map((h, i) => <th key={i} className={`${th} ${i === 0 ? stickyName : i === 4 ? stickyEdit : ""}`}>{h}</th>)}</tr></thead>
            <tbody>
              {pieces.map((p) => {
                const r = nowRate(p);
                const n = p.work_items[0]?.count ?? 0;
                return [
                  <tr key={p.id} className={editP?.id === p.id ? "bg-slate-50" : "bg-white"}>
                    <td className={`${td} font-semibold text-slate-900 ${stickyName}`}>{p.name}{offTag(p.off_from)}</td>
                    <td className={td}>{r ? <>{baht(Number(r.rate))} per {p.unit}{r.from_date > today && <span className="block text-[13px] text-slate-500">from {fmtDate(r.from_date)}</span>}</> : "No rate yet"}</td>
                    <td className={td}>Chosen each time{p.people.length ? `. Usual: ${names(p.people)}` : ""}</td>
                    <td className={td}>{p.cycle === "quarterly" ? "Every 3 months" : "Monthly"}</td>
                    <td className={`${td} text-right ${stickyEdit}`}>{editLink(p.id, p.name)}</td>
                  </tr>,
                  editP?.id === p.id && (
                    <tr key={`${p.id}-e`}><td colSpan={5} className="border-b border-slate-200 bg-slate-50 p-0">
                      <Panel row title={`Edit: ${p.name}`}>
                        <PieceForm today={today} p={p} lockCycle={n > 0} />
                        <div className="grid gap-5 md:grid-cols-3">
                          <People kind="piece" typeId={p.id} people={p.people} staff={staff} sub="They see this tab in Work log and are ticked for you there. On an item the team picks from these people; only you can add somebody else. The amount is split by the number ticked." />
                          <Rates p={p} used={used} editing={p.rates.find((x) => x.id === sp.rate && !used.has(x.id))} today={today} />
                          <OffOrDelete kind="piece" id={p.id} name={p.name} off={p.off_from} today={today} usedBy={n} />
                        </div>
                      </Panel>
                    </td></tr>
                  ),
                ];
              })}
              {!pieces.length && <tr><td colSpan={5} className={`${td} text-slate-500`}>No piece types yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3.5 text-[13px] text-slate-500">Study Abroad, Summer and Visa follow the case, so they stay in Team commission.</p>
      </section>
    </AppShell>
  );
}

function Head({ title, sub, add, href }: { title: string; sub: string; add: string; href: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div className="min-w-0 flex-[1_1_420px]">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="mt-0.5 text-[13px] text-slate-500">{sub}</p>
      </div>
      <Link href={href} scroll={false} data-edit className={btnMain}>{add}</Link>
    </div>
  );
}

// row: under a row of the table, so on a phone it is as wide as the phone.
const Panel = ({ title, children, row = false }: { title: string; children: React.ReactNode; row?: boolean }) => (
  <div className={`${row ? "sticky left-0 max-w-[calc(100vw-2rem)]" : ""} flex flex-col gap-5 border-y border-slate-200 bg-slate-50 px-5 py-4`}>
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    {children}
  </div>
);
const Box = ({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
    <div><h4 className="font-semibold text-slate-900">{title}</h4><p className="mt-0.5 text-[13px] text-slate-500">{sub}</p></div>
    {children}
  </div>
);
const Cancel = ({ href = "/admin/types" }: { href?: string }) => <Link href={href} scroll={false} className={btn}>Cancel</Link>;

function ActivityForm({ staff, a }: { staff: Staff[]; a?: Activity }) {
  return (
    <form key={a ? `${a.name}|${a.team_pct}|${a.supervisor_id}|${a.supervisor_pct}` : "new"} action={saveActivityType} className="flex flex-wrap items-end gap-3">
      {a && <input type="hidden" name="id" value={a.id} />}
      <Field label="Name" className="flex-[2_1_220px]"><input name="name" defaultValue={a?.name} required maxLength={60} className={inputCls} /></Field>
      <Field label="Team share (% of profit)" className="flex-[1_1_150px]"><input name="team_pct" defaultValue={a ? Number(a.team_pct) : 30} required inputMode="decimal" className={inputCls} /></Field>
      <Field label="Usual supervisor" className="flex-[1_1_150px]">
        <select name="supervisor_id" defaultValue={a?.supervisor_id ?? ""} className={inputCls}>
          <option value="">None</option>{staff.map((x) => <option key={x.id} value={x.id}>{x.codename}</option>)}
        </select>
      </Field>
      <Field label="Supervisor share (%)" className="flex-[1_1_130px]"><input name="supervisor_pct" defaultValue={a ? Number(a.supervisor_pct) : 15} required inputMode="decimal" className={inputCls} /></Field>
      <div className={`${formEnd} w-full`}>{!a && <Cancel />}<Submit>{a ? "Save changes" : "Add activity type"}</Submit></div>
    </form>
  );
}

function PieceForm({ p, today, lockCycle = false }: { p?: Piece; today: string; lockCycle?: boolean }) {
  const tick = "flex items-center gap-2 text-sm";
  return (
    <form key={p ? `${p.name}|${p.unit}|${p.date_label}|${p.has_link}|${p.counts_many}|${p.admin_only}|${p.cycle}` : "new"} action={savePieceType} className="flex flex-col gap-3">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Name (the tab in Work log)" className="flex-[2_1_200px]"><input name="name" defaultValue={p?.name} required maxLength={60} placeholder="YouTube" className={inputCls} /></Field>
        <Field label="One piece is a" className="flex-[1_1_110px]"><input name="unit" defaultValue={p?.unit} required maxLength={30} placeholder="clip" className={inputCls} /></Field>
        <Field label="The date is (optional)" className="flex-[1_1_140px]"><input name="date_label" defaultValue={p?.date_label} maxLength={40} placeholder="Published on" className={inputCls} /></Field>
        <Field label="Paid" className="flex-[1_1_120px]">
          <select name={lockCycle ? undefined : "cycle"} disabled={lockCycle} defaultValue={p?.cycle ?? "next_month"} title={lockCycle ? "Cannot change once the type has items" : undefined} className={inputCls}>
            <option value="next_month">Monthly</option><option value="quarterly">Every 3 months</option>
          </select>
          {lockCycle && <input type="hidden" name="cycle" value={p!.cycle} />}
        </Field>
        <Field label="Who adds items" className="flex-[1_1_130px]">
          <select name="admin_only" defaultValue={p?.admin_only ? "yes" : "no"} className={inputCls}><option value="no">Its people</option><option value="yes">Only admin</option></select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label className={tick}><input type="checkbox" name="has_link" defaultChecked={p?.has_link} className="size-4 accent-navy" />Each item has a link (the same link cannot be added twice)</label>
        <label className={tick}><input type="checkbox" name="counts_many" defaultChecked={p?.counts_many} className="size-4 accent-navy" />One entry can count several</label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {!p && <>
          <Field label="Rate (฿ each)" className="w-32"><input name="rate" required inputMode="decimal" className={inputCls} /></Field>
          <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">Rate from</span><DatePick name="from_date" defaultValue={`${today.slice(0, 7)}-01`} label="Rate from" /></div>
        </>}
        <div className={`${formEnd} ml-auto`}>{!p && <Cancel />}<Submit>{p ? "Save changes" : "Add piece type"}</Submit></div>
      </div>
    </form>
  );
}

function People({ kind, typeId, people, staff, sub }: { kind: string; typeId: string; people: Person[]; staff: Staff[]; sub: string }) {
  const others = staff.filter((x) => !people.some((p) => p.staff.id === x.id));
  return (
    <Box title="Usual people" sub={sub}>
      <ul>
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-1.5">
            <span className="font-medium">{p.staff.codename}</span>
            <DeleteButton small action={removePerson} fields={{ kind, id: p.id, type_id: typeId }} label="Take off" question={`Take ${p.staff.codename} off?`} confirm="Yes, take off" />
          </li>
        ))}
        {!people.length && <li className="py-1 text-slate-500">Nobody yet.</li>}
      </ul>
      {others.length > 0 && (
        <form action={addPerson} className="flex flex-wrap gap-2">
          <input type="hidden" name="kind" value={kind} /><input type="hidden" name="type_id" value={typeId} />
          <select key={others[0].id + others.length} name="staff_id" aria-label="Person to add" defaultValue={others[0].id} className={`${inputCls} !w-auto`}>{others.map((o) => <option key={o.id} value={o.id}>{o.codename}</option>)}</select>
          <Submit variant="ghost">+ Add person</Submit>
        </form>
      )}
    </Box>
  );
}

function Rates({ p, used, editing, today }: { p: Piece; used: Set<string>; editing?: Rate; today: string }) {
  return (
    <Box title="Rate" sub="Filled in for you in Work log. Items before a new date keep the old rate. A rate already used by an item is locked.">
      <ul>
        {p.rates.map((r) => (
          <li key={r.id} className="border-b border-slate-100 py-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><b>{baht(Number(r.rate))}</b> per {p.unit}<span className="block text-[13px] text-slate-500">from {fmtDate(r.from_date)}</span></span>
              {used.has(r.id) ? <span className="text-xs text-slate-500">Locked: in use</span> : (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <Link href={`/admin/types?edit=${p.id}&rate=${r.id}`} scroll={false} data-edit className={btnSmall}>Edit</Link>
                  {p.rates.length > 1 && <DeleteButton small action={deleteRate} fields={{ id: r.id, type_id: p.id }} question="Delete this rate?" />}
                </span>
              )}
            </div>
            {editing?.id === r.id && <div className="mt-2 rounded-lg bg-slate-50 p-3"><RateForm p={p} rate={r} today={today} /></div>}
          </li>
        ))}
      </ul>
      <RateForm key={`new${p.rates.length}`} p={p} today={today} />
    </Box>
  );
}

function RateForm({ p, rate, today }: { p: Piece; rate?: Rate; today: string }) {
  return (
    <form action={saveRate} className="flex flex-col gap-2">
      <input type="hidden" name="type_id" value={p.id} />{rate && <input type="hidden" name="id" value={rate.id} />}
      <Field label={rate ? "Edit rate (฿)" : "New rate (฿)"}><input name="rate" defaultValue={rate ? Number(rate.rate) : ""} required inputMode="decimal" className={`${inputCls} !w-32`} /></Field>
      <div className="flex flex-col gap-1"><span className="text-[13px] font-medium text-slate-600">From</span><DatePick name="from_date" defaultValue={rate?.from_date ?? today} label="Rate from" /></div>
      <div className={formEnd}>{rate && <Cancel href={`/admin/types?edit=${p.id}`} />}<Submit>{rate ? "Save changes" : "Save new rate"}</Submit></div>
    </form>
  );
}

function OffOrDelete({ kind, id, name, off, today, usedBy, unit = ["item", "items"] }: { kind: string; id: string; name: string; off: string | null; today: string; usedBy: number; unit?: [string, string] }) {
  return (
    <Box title="Stop using or delete" sub="Switched off from a date, it can no longer be picked. Its history and payouts stay.">
      {off ? (
        <form action={setOff} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
          <span>Off from {fmtDate(off)}</span><Submit variant="ghost">Use it again</Submit>
        </form>
      ) : (
        <form action={setOff} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
          <DatePick name="off_from" defaultValue={today} label="Switch off from" /><Submit variant="ghost">Switch off</Submit>
        </form>
      )}
      <div className="border-t border-slate-100 pt-3 text-[13px] text-slate-500">
        {usedBy ? `Used by ${usedBy} ${unit[usedBy === 1 ? 0 : 1]}, so it can only be switched off.`
          : <><span className="mb-1.5 block">Nobody has used it yet.</span><DeleteButton action={deleteType} fields={{ kind, id }} label="Delete type" question={`Delete ${name}?`} /></>}
      </div>
    </Box>
  );
}
