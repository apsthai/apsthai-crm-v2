import Image from "next/image";
import Link from "next/link";
import { cache } from "react";

import { getMe, isViewer, seesAll } from "@/lib/auth";
import { addDays, todayBangkok } from "@/lib/dates";
import { IS_TEST } from "@/lib/supabase/config";
import { Icon, type IconName } from "./icons";
import { ReadOnlyGuard } from "./read-only-guard";

// Pages that live under Today in the menu.
const TODAY = ["/dashboard", "/reminders", "/approvals"];
const isOn = (href: string, active: string) => (href === "/dashboard" ? TODAY : [href]).some((x) => active.startsWith(x));

// What is waiting for this person. Staff: their own tasks late or due today. Admin and viewer: tasks more than 7 days
// late, and successes waiting for approval.
export const getWaiting = cache(async () => {
  const { supabase, me } = await getMe();
  const all = seesAll(me);
  const today = todayBangkok();
  const tasks = supabase.from("tasks").select("id", { count: "exact", head: true }).is("done_at", null);
  const [remind, approve] = await Promise.all([
    all ? tasks.lt("due_date", addDays(today, -7)) : tasks.eq("assigned_to", me.id).lte("due_date", today),
    all ? supabase.from("stage_updates").select("id", { count: "exact", head: true }).eq("approval", "pending") : Promise.resolve({ count: 0 }),
  ]);
  return { reminders: remind.count ?? 0, approvals: approve.count ?? 0 };
});

// Work log is in the menu only for people who are in one of its types (the database decides which types a person sees).
export const hasWorkLog = cache(async () => {
  const { supabase, me } = await getMe();
  if (seesAll(me)) return true;
  const { count } = await supabase.from("piece_types").select("id", { count: "exact", head: true });
  return (count ?? 0) > 0;
});

const Count = ({ n }: { n: number }) => n ? <span className="rounded-full bg-navy px-1.5 text-xs leading-5 font-semibold text-white">{n}</span> : null;

// The menu: along the top on a computer, a bar at the bottom on a phone.
export async function AppShell({ active, children }: { name?: string; active: string; children: React.ReactNode }) {
  const { me } = await getMe();
  const viewer = isViewer(me);
  const [w, workLog] = await Promise.all([getWaiting(), hasWorkLog()]);
  const waiting = w.reminders + w.approvals;
  const nav = [
    { href: "/dashboard", label: "Today", badge: waiting },
    { href: "/cases", label: "Cases" },
    { href: "/activities", label: "Activities" },
    ...(workLog ? [{ href: "/work-log", label: "Work log" }] : []),
    ...(seesAll(me) ? [{ href: "/financial", label: "Financial" }, { href: "/admin", label: "Admin" }] : []),
  ] as { href: string; label: string; badge?: number }[];
  const bar = [
    { href: "/dashboard", label: "Today", icon: "today", badge: waiting },
    { href: "/cases", label: "Cases", icon: "cases" },
    ...(viewer ? [] : [{ href: "/cases/new", label: "New", icon: "plus" }]),
    { href: "/more", label: "More", icon: "more" },
  ] as { href: string; label: string; icon: IconName; badge?: number }[];
  const barOn = active === "/cases/new" ? "/cases/new" : bar.find((b) => isOn(b.href, active))?.href ?? "/more";
  return (
    <div className="min-h-dvh">
      {IS_TEST && <p className="no-print bg-amber-100 px-4 py-1.5 text-center text-[13px] font-medium text-amber-900">Test copy · sample data only. Nothing here changes the real CRM.</p>}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6">
          <Link href="/dashboard" aria-label="APSthai CRM home">
            <Image src="/logo.png" alt="APSthai" width={848} height={342} priority className="h-auto w-20 md:w-24" />
          </Link>
          <nav aria-label="Main" className="hidden flex-1 flex-wrap gap-0.5 text-sm md:flex">
            {nav.map((n) => {
              const on = isOn(n.href, active);
              return (
                <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined}
                  className={`flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 ${on ? "bg-navy-50 font-semibold text-navy" : "text-slate-600 hover:bg-slate-50 hover:text-navy"}`}>
                  {n.label}<Count n={n.badge ?? 0} />
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-600">
            {viewer && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800" title="You can see everything but cannot change anything">View only</span>}
            {!viewer && <Link href="/cases/new" title="New case" className="hidden min-h-10 items-center gap-1.5 rounded-lg bg-navy px-4 font-medium text-white hover:bg-navy-dark md:flex"><Icon name="plus" size={18} />New</Link>}
            <Link href="/account" className="flex min-h-10 items-center gap-1.5 hover:text-navy" title="My account · change password"><Icon name="person" size={20} />{me.codename}</Link>
            <form action="/auth/signout" method="post" className="hidden md:block">
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] hover:border-navy hover:text-navy">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main id="main" data-readonly={viewer ? "" : undefined} className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-6 pb-28 sm:px-6 md:pt-7 md:pb-12">{children}</main>
      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">
        {bar.map((b) => {
          const on = barOn === b.href;
          return (
            <Link key={b.href} href={b.href} aria-current={on ? "page" : undefined}
              className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${on ? "font-semibold text-navy" : "text-slate-600"}`}>
              <Icon name={b.icon} />{b.label}
              {b.badge ? <span className="absolute top-0.5 left-1/2 ml-2"><Count n={b.badge} /></span> : null}
            </Link>
          );
        })}
      </nav>
      {viewer && <ReadOnlyGuard />}
    </div>
  );
}

// The pages under Today. Staff: their day and reminders. Admin and viewer: Flight Deck, reminders and approvals.
export async function TodayTabs({ active }: { active: string }) {
  const { me } = await getMe();
  const all = seesAll(me);
  const w = await getWaiting();
  const tabs = [
    { href: "/dashboard", label: all ? "Flight Deck" : "My day", n: 0 },
    { href: "/reminders", label: "Reminders", n: w.reminders },
    ...(all ? [{ href: "/approvals", label: "Approvals", n: w.approvals }] : []),
  ];
  return (
    <nav aria-label="Today" className="no-print flex flex-wrap gap-1 self-start rounded-lg bg-slate-200 p-1 text-sm">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${active === t.href ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
          {t.label}<Count n={t.n} />
        </Link>
      ))}
    </nav>
  );
}

export function Card({ title, sub, right, children, className = "" }:
  { title?: string; sub?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-slate-200 bg-white p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
            {sub && <p className="mt-0.5 text-[13px] text-slate-500">{sub}</p>}
          </div>
          {right && <div className="text-[13px] text-slate-500">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Tile({ label, value, sub, tone = "ink" }:
  { label: string; value: string; sub?: string; tone?: "ink" | "navy" | "red" }) {
  const color = tone === "red" ? "text-brand-red" : tone === "navy" ? "text-navy" : "text-slate-900";
  return (
    <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1 rounded-xl border border-slate-200 bg-white px-[18px] py-4">
      <span className="text-[13px] text-slate-500">{label}</span>
      <span className={`text-[28px] leading-tight font-semibold ${color}`}>{value}</span>
      {sub && <span className="text-[13px] text-slate-500">{sub}</span>}
    </div>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="text-[13px] font-semibold tracking-wide text-slate-500 uppercase">{children}</h2>;
}

export function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-2.5 rounded-full bg-navy-50">
      <div className="h-2.5 rounded-full bg-navy" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}
