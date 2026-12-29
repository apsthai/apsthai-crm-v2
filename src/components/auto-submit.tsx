"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

// Filters that apply as soon as something is chosen, on every page the same: no Show or Filter button.
// Typing applies by itself after a short stop, or at once with Enter.
export function AutoSubmit({ children, action, className }: { children: React.ReactNode; action: string; className?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const form = useRef<HTMLFormElement>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const go = () => {
    clearTimeout(wait.current);
    if (!form.current) return;
    const q = new URLSearchParams([...new FormData(form.current)].filter(([, v]) => v !== "") as [string, string][]);
    router.replace(`${action}?${q}`, { scroll: false });
  };
  // Going back in the browser puts the typed words back too.
  useEffect(() => {
    for (const el of form.current?.querySelectorAll<HTMLInputElement>("input:not([type=hidden])") ?? []) if (el !== document.activeElement) el.value = params.get(el.name) ?? "";
  }, [params]);
  useEffect(() => () => clearTimeout(wait.current), []);
  return (
    <form ref={form} action={action} className={className} onSubmit={(e) => { e.preventDefault(); go(); }}
      onChange={(e) => { if (e.target instanceof HTMLSelectElement) go(); else { clearTimeout(wait.current); wait.current = setTimeout(go, 500); } }}>{children}</form>
  );
}
