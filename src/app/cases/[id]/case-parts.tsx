"use client";

import { useEffect, useState } from "react";

// On a phone the case page is shown one part at a time; on a computer everything is on the page and the buttons are hidden.
// Each card carries data-part with the part it belongs to; globals.css hides the others below the md width.
export type Part = "work" | "schools" | "notes" | "details";

const EDIT_CASE = "edit-case";

// "Edit case" in the menu at the top: closes the menu, opens the edit box in Case details and goes to it. No page load, so it
// works every time it is pressed.
export function EditCaseButton({ className }: { className: string }) {
  return (
    <button type="button" className={className} onClick={(e) => {
      e.currentTarget.closest("details")?.removeAttribute("open");
      window.dispatchEvent(new Event(EDIT_CASE));
    }}>Edit case</button>
  );
}

// Saving loads the page again, so the part that was open is kept here and used once more after a save.
let lastPart: Part | null = null;

export function CaseParts({ saved, tabs, children }: { saved: boolean; tabs: [Part, string][]; children: React.ReactNode }) {
  const [at, setAt] = useState<Part>(() => (saved && lastPart) || "work");
  useEffect(() => { lastPart = at; }, [at]);
  useEffect(() => {
    const show = () => {
      setAt("details");
      requestAnimationFrame(() => {
        const box = document.getElementById("edit-case") as HTMLDetailsElement | null;
        if (box) { box.open = true; box.scrollIntoView({ block: "center" }); }
      });
    };
    window.addEventListener(EDIT_CASE, show);
    return () => window.removeEventListener(EDIT_CASE, show);
  }, []);
  return (
    <div data-parts={at} className="flex flex-col gap-5" onClick={(e) => {
      const to = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go; // e.g. the latest note opens Notes
      if (to) { setAt(to as Part); window.scrollTo({ top: 0 }); }
    }}>
      <div role="group" aria-label="Parts of the case" className="sticky top-0 z-20 -mx-4 bg-slate-100 px-4 py-2 md:hidden">
        <div className="flex gap-1 rounded-lg bg-slate-200 p-1 text-sm">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={at === k} onClick={() => setAt(k)}
              className={`min-h-10 flex-1 rounded-md px-1 ${at === k ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600"}`}>{l}</button>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
