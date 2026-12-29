"use client";

import { btnMain } from "@/components/buttons";
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()}
      className={btnMain}>
      Print / Save as PDF
    </button>
  );
}
