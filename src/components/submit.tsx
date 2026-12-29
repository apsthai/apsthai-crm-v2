"use client";

import { useFormStatus } from "react-dom";
import { btn, btnMain, btnMainSmall, btnRed, btnRedSmall, btnSmall } from "./buttons";

const LOOK = { primary: [btnMain, btnMainSmall], ghost: [btn, btnSmall], danger: [btnRed, btnRedSmall] };

// A submit button that shows a spinner and blocks double clicks while the form is saving.
export function Submit({ children, className = "", variant = "primary", small = false, name, value, busy = false }:
  { children: React.ReactNode; className?: string; variant?: "primary" | "ghost" | "danger"; small?: boolean; name?: string; value?: string; busy?: boolean }) {
  const pending = useFormStatus().pending || busy; // busy: for a form that sends itself
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={`${LOOK[variant][small ? 1 : 0]} ${className}`}>
      {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current" />}
      {children}
    </button>
  );
}
