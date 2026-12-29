"use client";

import { useEffect } from "react";
import { crmOpened } from "@/app/team/opened";

const EVERY = 15 * 60 * 1000;
let last = 0; // one per open tab

// Tells the database that this person opened the CRM today, at most once in 15 minutes. No page or click is sent.
export function Opened() {
  useEffect(() => {
    if (Date.now() - last < EVERY) return;
    last = Date.now();
    crmOpened().catch(() => {});
  });
  return null;
}
