"use client";

// A filter form that applies a list as soon as it is chosen. Typing still needs Enter or the button.
export function AutoSubmit({ children, ...form }: { children: React.ReactNode; action: string; className?: string }) {
  return <form {...form} onChange={(e) => { if (e.target instanceof HTMLSelectElement) e.currentTarget.requestSubmit(); }}>{children}</form>;
}
