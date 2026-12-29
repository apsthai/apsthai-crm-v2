"use server";

import { adminDb, back, num, s } from "../shared";

const here = "/admin/pay-dates";

export async function savePayDates(fd: FormData) {
  const sb = await adminDb();
  const month = s(fd, "month");
  const { error } = await sb.rpc("save_pay_dates", { p_month: month, p_team: s(fd, "team"), p_partner: s(fd, "partner") });
  back(error ? `${here}?edit=${month?.slice(0, 7)}` : here, error);
}

export async function addPayMonths(fd: FormData) {
  const sb = await adminDb();
  const { error } = await sb.rpc("add_pay_months", { p_count: num(fd, "count") });
  back(here, error);
}

export async function deleteLastPayMonth(fd: FormData) {
  const sb = await adminDb();
  const { error } = await sb.rpc("delete_last_pay_month", { p_month: s(fd, "month") });
  back(here, error, "deleted");
}
