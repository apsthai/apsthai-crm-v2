import Link from "next/link";
import { AppShell, hasWorkLog } from "@/components/app-shell";
import { Icon, type IconName } from "@/components/icons";
import { getMe, seesAll } from "@/lib/auth";

type Item = { href: string; icon: IconName; label: string; sub: string };

const row = "flex min-h-16 w-full items-center gap-4 border-b border-slate-100 px-4 py-3 text-left last:border-0 hover:bg-slate-50";
const Inside = ({ icon, label, sub }: Omit<Item, "href">) => (
  <>
    <span className="text-navy"><Icon name={icon} /></span>
    <span className="flex-1 font-medium text-slate-900">{label}<span className="block text-[13px] font-normal text-slate-500">{sub}</span></span>
    <span className="text-slate-400"><Icon name="next" size={18} /></span>
  </>
);
const List = ({ items }: { items: Item[] }) => items.map(({ href, ...i }) => <Link key={href} href={href} className={row}><Inside {...i} /></Link>);
const card = "overflow-hidden rounded-xl border border-slate-200 bg-white";

// The rest of the menu on a phone (the last button of the bottom bar).
export default async function MorePage() {
  const { me } = await getMe();
  const office: Item[] = [
    { href: "/flight-deck", icon: "today", label: "Flight Deck", sub: "Targets, money, team" },
    ...(me.role === "admin" ? [{ href: "/team", icon: "person", label: "Team usage", sub: "Who opened the CRM, notices" } as Item] : []),
    { href: "/financial", icon: "money", label: "Financial", sub: "To collect, invoices, payouts" },
    { href: "/admin", icon: "admin", label: "Admin", sub: "Staff, types, schools, services" },
  ];
  return (
    <AppShell active="/more">
      <h1 className="text-2xl font-semibold text-slate-900">More</h1>
      <section className={card}><List items={[{ href: "/activities", icon: "activity", label: "Activities", sub: "Courses, competitions, US Application" },
        ...((await hasWorkLog()) ? [{ href: "/work-log", icon: "log", label: "Work log", sub: "Work that is paid per piece" } as Item] : [])]} /></section>
      {seesAll(me) && <section className={card}><List items={office} /></section>}
      <section className={card}>
        <List items={[{ href: "/account", icon: "person", label: "My account", sub: "Change password" }]} />
        <a href="/auth/signout" className={row}><Inside icon="out" label="Sign out" sub={`Signed in as ${me.codename}`} /></a>
      </section>
    </AppShell>
  );
}
