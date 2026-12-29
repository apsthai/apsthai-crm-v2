"use client";

import { useRouter } from "next/navigation";
import { btn } from "@/components/buttons";

export function MonthSelect({ value, options }: { value: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  return (
    <select aria-label="Month" value={value} onChange={(e) => router.push(`/financial/payouts?m=${e.target.value}`, { scroll: false })}
      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] font-semibold text-slate-900 outline-none focus:border-navy">
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function PrintRound() {
  return (
    <button type="button" onClick={() => window.print()}
      className={btn}>
      Print statement
    </button>
  );
}
