"use client";

import { useRouter } from "next/navigation";

export function ReceiptMonth({ value, options }: { value: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  return (
    <select aria-label="Month" value={value} onChange={(e) => router.push(`/financial/money-in?m=${e.target.value}`, { scroll: false })}
      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] font-semibold text-slate-900 outline-none focus:border-navy">
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
