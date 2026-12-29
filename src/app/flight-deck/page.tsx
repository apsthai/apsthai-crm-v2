import { redirect } from "next/navigation";
import { AppShell, Bar, Card, TodayTabs } from "@/components/app-shell";
import { getMe, seesAll } from "@/lib/auth";
import { loadCycles, type CycleData } from "@/lib/cycle-data";
import { cycleOf, cycleStarting, daysBetween, fmtLongDate, fmtMonthShort, todayBangkok } from "@/lib/dates";
import { fmtTHBShort } from "@/lib/money";
import { FlightDeck } from "./deck";
import { loadFlightDeck, loadOutlook } from "./flight-data";

// ?view=2027 shows the cycle Sep 2027 - Aug 2028; ?view=2026v2027 compares two cycles next to each other.
// No view: today's cycle.
function parseView(view: string | undefined, current: number) {
  const one = /^(\d{4})$/.exec(view ?? "");
  if (one) return [Number(one[1])];
  const two = /^(\d{4})v(\d{4})$/.exec(view ?? "");
  if (two && Number(two[2]) === Number(two[1]) + 1) return [Number(two[1]), Number(two[2])];
  return [current];
}

// The Flight Deck: where the company is in its cycle. Admin and viewer only; what needs doing today is on Today.
export default async function FlightDeckPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { supabase, me } = await getMe();
  if (!seesAll(me)) redirect("/dashboard");
  const today = todayBangkok();
  const cycle = cycleOf(today);
  const thisYear = Number(cycle.start.slice(0, 4));
  const years = parseView((await searchParams).view, thisYear);
  const [admin, fd, cy] = await Promise.all([loadOutlook(supabase, today), loadFlightDeck(supabase, today, cycle), loadCycles(supabase, today, years.map(cycleStarting))]);
  const day = daysBetween(cycle.start, today) + 1, total = daysBetween(cycle.start, cycle.end) + 1;
  const view = years.join("v");
  return (
    <AppShell active="/flight-deck">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Flight Deck</h1>
          <p className="mt-1 text-sm text-slate-500">{fmtLongDate(today)} · {cycle.label} · day {day} of {total} ({Math.round((day / total) * 100)}% of the cycle gone)</p>
        </div>
        <TodayTabs active="/flight-deck" />
      </div>
      <CyclePicker view={view} thisYear={thisYear} />
      <AdminView admin={admin} fd={fd} cy={cy} current={view === String(thisYear)} />
    </AppShell>
  );
}

type Admin = Awaited<ReturnType<typeof loadOutlook>>;
type FD = Awaited<ReturnType<typeof loadFlightDeck>>;

const cyLabel = (y: number) => `Sep ${y} - Aug ${y + 1}`;

// Choose one cycle (today's is the default) or two cycles next to each other to compare.
function CyclePicker({ view, thisYear }: { view: string; thisYear: number }) {
  const ys = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];
  return (
    <form action="/flight-deck" className="flex items-center gap-2 text-sm">
      <select name="view" defaultValue={view} aria-label="Cycle" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
        <optgroup label="One cycle">
          {ys.map((y) => <option key={y} value={String(y)}>{cyLabel(y)}{y === thisYear ? " (this cycle)" : ""}</option>)}
        </optgroup>
        <optgroup label="Compare two cycles">
          {ys.slice(0, -1).map((y) => <option key={y} value={`${y}v${y + 1}`}>{`${y}-${String(y + 1).slice(2)} vs ${y + 1}-${String(y + 2).slice(2)}`}</option>)}
        </optgroup>
      </select>
      <button className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-navy">Show</button>
    </form>
  );
}

function AdminView({ admin, fd, cy, current }: { admin: Admin; fd: FD; cy: CycleData[]; current: boolean }) {
  const max = Math.max(1, ...admin.forecast.map((f) => f.confirmed + f.pipeline));
  const maxPipe = Math.max(1, ...admin.pipeline.map((p) => p.thb));
  return (
    <>
      {admin.missingRate && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-brand-red">
          Some amounts are in a currency with no exchange rate yet, so they count as ฿0 below.
        </p>
      )}

      <FlightDeck fd={fd} cy={cy} current={current} />

      <div className="flex flex-wrap items-stretch gap-6">
        <Card title="Forecast, next 6 months" sub="Incl. VAT" className="flex-[3_1_520px]"
          right={<span className="flex gap-4 text-slate-600">
            <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-navy" />Confirmed</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-[#9dbbd3]" />Pipeline × probability</span>
          </span>}>
          <div className="mt-5 flex h-[220px] items-end gap-3 border-b border-slate-300">
            {admin.forecast.map((f) => {
              const total = f.confirmed + f.pipeline;
              return (
                <div key={f.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-xs font-semibold text-slate-700">{total ? fmtTHBShort(total) : ""}</span>
                  <div className="flex w-full max-w-14 flex-col justify-end" style={{ height: `${(total / max) * 100}%` }}>
                    {f.pipeline > 0 && <div className="rounded-t bg-[#9dbbd3]" style={{ height: `${(f.pipeline / total) * 100}%` }} />}
                    {f.confirmed > 0 && <div className={f.pipeline > 0 ? "bg-navy" : "rounded-t bg-navy"} style={{ height: `${(f.confirmed / total) * 100}%` }} />}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-3">
            {admin.forecast.map((f) => <span key={f.month} className="flex-1 text-center text-xs text-slate-500">{fmtMonthShort(f.month)}</span>)}
          </div>
        </Card>

        <Card title="Pipeline by service" sub="Active cases, value × probability, incl. VAT" className="flex-[2_1_340px]">
          {admin.pipeline.length === 0 ? <Empty text="No active cases yet." /> : (
            <div className="flex flex-col gap-3">
              {admin.pipeline.map((p) => (
                <div key={p.name} className="flex flex-col gap-1">
                  <div className="flex justify-between text-sm">
                    <span>{p.name} <span className="text-slate-500">· {p.cases} {p.cases === 1 ? "case" : "cases"}</span></span>
                    <span className="font-semibold">{fmtTHBShort(p.thb)}</span>
                  </div>
                  <Bar pct={(p.thb / maxPipe) * 100} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-2 text-sm text-slate-400">{text}</p>;
}
