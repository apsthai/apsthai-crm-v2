"use server";

import { adminDb, back, inUse, num, s } from "../shared";

type Kind = "activity" | "piece";
const TABLE = { activity: "activity_types", piece: "piece_types" } as const;
const PEOPLE = { activity: "activity_type_people", piece: "piece_type_people" } as const;
const kindOf = (fd: FormData): Kind => (s(fd, "kind") === "activity" ? "activity" : "piece");
const here = (id?: string | null) => (id ? `/admin/types?edit=${id}` : "/admin/types");
const dup = (e: { message: string; code?: string } | null, text: string) => (e?.code === "23505" ? text : e);
const pct = (n: number | null) => n !== null && n >= 0 && n <= 100;

export async function saveActivityType(fd: FormData) {
  const sb = await adminDb();
  const id = s(fd, "id");
  const row = { name: s(fd, "name"), team_pct: num(fd, "team_pct"), supervisor_id: s(fd, "supervisor_id"), supervisor_pct: num(fd, "supervisor_pct") };
  if (!row.name) return back(here(id), "Enter the name");
  if (!pct(row.team_pct) || !pct(row.supervisor_pct)) return back(here(id), "Enter each share as a number from 0 to 100");
  const res = id ? await sb.from("activity_types").update(row).eq("id", id).select("id").single()
    : await sb.from("activity_types").insert({ ...row, sort_order: 100 }).select("id").single();
  back(here(res.data?.id ?? id), dup(res.error, "There is already a type with this name"));
}

export async function savePieceType(fd: FormData) {
  const sb = await adminDb();
  const id = s(fd, "id");
  const row = {
    name: s(fd, "name"), unit: s(fd, "unit"), date_label: s(fd, "date_label") ?? "Date",
    has_link: fd.get("has_link") === "on", counts_many: fd.get("counts_many") === "on", admin_only: s(fd, "admin_only") === "yes",
    cycle: s(fd, "cycle") === "quarterly" ? "quarterly" : "next_month",
  };
  if (!row.name || !row.unit) return back(here(id), "Enter the name and what one piece is called");
  if (id) {
    const { error } = await sb.from("piece_types").update(row).eq("id", id);
    return back(here(id), dup(error, "There is already a type with this name"));
  }
  const rate = num(fd, "rate");
  if (!rate || !(rate > 0)) return back(here(), "Enter the rate in THB");
  const { data, error } = await sb.from("piece_types").insert({ ...row, sort_order: 100 }).select("id").single();
  if (error) return back(here(), dup(error, "There is already a type with this name"));
  const r = await sb.from("piece_rates").insert({ type_id: data.id, rate, from_date: s(fd, "from_date") });
  back(here(data.id), r.error);
}

export async function addPerson(fd: FormData) {
  const sb = await adminDb();
  const id = s(fd, "type_id")!;
  if (!s(fd, "staff_id")) return back(here(id), "Choose a person");
  const { error } = await sb.from(PEOPLE[kindOf(fd)]).insert({ type_id: id, staff_id: s(fd, "staff_id") });
  back(here(id), dup(error, "This person is already on the list"));
}

export async function removePerson(fd: FormData) {
  const sb = await adminDb();
  const { error } = await sb.from(PEOPLE[kindOf(fd)]).delete().eq("id", s(fd, "id")!);
  back(here(s(fd, "type_id")), error, "removed");
}

export async function saveRate(fd: FormData) {
  const sb = await adminDb();
  const type = s(fd, "type_id")!, id = s(fd, "id"), rate = num(fd, "rate");
  if (!rate || !(rate > 0)) return back(here(type), "Enter the rate in THB");
  const row = { type_id: type, rate, from_date: s(fd, "from_date") };
  const { error } = id ? await sb.from("piece_rates").update(row).eq("id", id) : await sb.from("piece_rates").insert(row);
  back(here(type), dup(error, "There is already a rate from this date"));
}

export async function deleteRate(fd: FormData) {
  const sb = await adminDb();
  const type = s(fd, "type_id")!;
  const { count } = await sb.from("piece_rates").select("id", { count: "exact", head: true }).eq("type_id", type);
  if ((count ?? 0) <= 1) return back(here(type), "A type needs at least one rate. Change this one instead");
  const { error } = await sb.from("piece_rates").delete().eq("id", s(fd, "id")!);
  back(here(type), error, "deleted");
}

// Switched off from a date: it can no longer be picked. Its history and payouts stay. No date = in use again.
export async function setOff(fd: FormData) {
  const sb = await adminDb();
  const id = s(fd, "id")!;
  const { error } = await sb.from(TABLE[kindOf(fd)]).update({ off_from: s(fd, "off_from") }).eq("id", id);
  back(here(id), error);
}

// Only a type nobody has used yet. Its rates and usual people go with it.
export async function deleteType(fd: FormData) {
  const sb = await adminDb();
  const id = s(fd, "id")!;
  const { error } = await sb.from(TABLE[kindOf(fd)]).delete().eq("id", id);
  if (error) return back(here(id), inUse(error, "This type") ?? error);
  back(here(), null, "deleted");
}
