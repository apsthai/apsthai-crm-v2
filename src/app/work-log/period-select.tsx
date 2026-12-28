"use client";

import { useRouter } from "next/navigation";

export function PeriodSelect({ type, value, options }: { type: string; value: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  return (
    <select aria-label="Period" value={value} onChange={(e) => router.push(`/work-log?t=${type}&p=${e.target.value}`, { scroll: false })}
      className="self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] font-semibold text-slate-900 outline-none focus:border-navy">
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
