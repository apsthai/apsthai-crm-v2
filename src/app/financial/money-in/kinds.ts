// What a receipt, or a part of one, can be for. The same list is checked in the database (payments.kind).
export const KINDS = [
  { id: "commission", name: "Commission" },
  { id: "activity", name: "Activity" },
  { id: "visa", name: "Visa" },
  { id: "career_test", name: "Career Test" },
  { id: "other", name: "Other" },
] as const;
export type Kind = (typeof KINDS)[number]["id"];
export const kindName = (id: string) => KINDS.find((k) => k.id === id)?.name ?? id;

export const OTHER = ["Venue fee", "Old system, team already paid"];
export const WAITING = "No case yet: waiting for a case";
