"use client";

import { FindPick, type Found } from "./find-pick";

export type CaseOption = Found;

// Find an open case.
export const CasePick = (p: { cases: CaseOption[]; value: string; onChange: (id: string) => void; name?: string }) =>
  <FindPick options={p.cases} value={p.value} onChange={p.onChange} name={p.name} label="Case" none="No open case with this name." />;
