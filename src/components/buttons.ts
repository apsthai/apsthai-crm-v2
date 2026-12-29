// The looks of every button in the CRM (owner, 29 Dec 2026). Two sizes: normal, and small for a button in a row of a table or list.
// One navy button for the main thing on a page or form, white for the others, red words for delete, remove and cancel.
const base = "inline-flex cursor-pointer list-none items-center justify-center gap-2 rounded-lg border text-center font-medium transition disabled:cursor-default disabled:opacity-50";
const normal = `${base} min-h-10 px-4 py-1.5 text-sm`;
const small = `${base} min-h-8 px-3 py-1 text-[13px]`;
const white = "border-slate-300 bg-white text-navy hover:border-navy";
const navy = "border-transparent bg-navy text-white hover:bg-navy-dark";
const red = "border-red-300 bg-white text-brand-red hover:bg-red-50";

export const btn = `${normal} ${white}`;
export const btnSmall = `${small} ${white}`;
export const btnMain = `${normal} ${navy}`;
export const btnMainSmall = `${small} ${navy}`;
export const btnRed = `${normal} ${red}`;
export const btnRedSmall = `${small} ${red}`;

// The last line of every form: Cancel first, then Save, on the right.
export const formEnd = "flex flex-wrap items-center justify-end gap-2";
